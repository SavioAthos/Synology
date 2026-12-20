//! PS5Upload Fork by Savio: access to the Synology NAS. Created by Savio(TM).
//!
//! The Synology package mounts the NAS read-only (`/` of the host at `PS5UPLOAD_NAS_ROOT`, by
//! default `/nas`) so the app can reach every volume (`/nas/volume1`, `/nas/volume2`, USB disks…).
//! Because that is the whole NAS, `PS5UPLOAD_NAS_LOGIN=1` locks the API: a browser on the LAN must
//! first sign in with the user name and password of a DSM **administrator**. The engine checks
//! them against DSM itself (`PS5UPLOAD_DSM_URL`, by default `http://127.0.0.1:5000`, the NAS's own
//! web API: the container uses host networking) and never stores the password: it keeps only a
//! random session token, in memory, sent back as an HttpOnly cookie.
//!
//! What stays open without a session: requests from the NAS itself (loopback), the paths the
//! console and invited friends use, which check their own tokens (`crate::off_loopback_public_path`),
//! the web pages and their files (they hold no data), and the sign-in endpoints below.

use std::collections::HashMap;
use std::net::SocketAddr;
use std::sync::{LazyLock, Mutex};
use std::time::Duration;

use axum::extract::{ConnectInfo, Request};
use axum::http::{HeaderMap, HeaderValue, StatusCode, header};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use serde::Deserialize;
use serde_json::{Value, json};

const COOKIE: &str = "ps5uf_session";
const SESSION_TTL: Duration = Duration::from_secs(12 * 60 * 60);
const DSM_TIMEOUT: Duration = Duration::from_secs(15);

/// A signed-in browser. Kept by the hash of its token (the token itself is only in the cookie),
/// in memory and in `$HOME/.ps5upload/nas-sessions.json`, so a restart of the container does
/// not sign everyone out. Each use pushes the end SESSION_TTL further (an active page stays in).
#[derive(serde::Serialize, Deserialize, Clone)]
struct Session {
    user: String,
    /// Unix seconds.
    expires: u64,
}

static SESSIONS: LazyLock<Mutex<HashMap<String, Session>>> =
    LazyLock::new(|| Mutex::new(load_sessions()));

/// When the session file was last written (unix seconds), so a busy page writes it rarely.
static SESSIONS_SAVED: Mutex<u64> = Mutex::new(0);

fn now_secs() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn token_hash(token: &str) -> String {
    blake3::hash(token.as_bytes()).to_hex().to_string()
}

fn sessions_path() -> std::path::PathBuf {
    let home = std::env::var("HOME").unwrap_or_else(|_| "/data".into());
    std::path::Path::new(&home)
        .join(".ps5upload")
        .join("nas-sessions.json")
}

fn load_sessions() -> HashMap<String, Session> {
    let now = now_secs();
    std::fs::read_to_string(sessions_path())
        .ok()
        .and_then(|t| serde_json::from_str::<HashMap<String, Session>>(&t).ok())
        .map(|m| m.into_iter().filter(|(_, s)| s.expires > now).collect())
        .unwrap_or_default()
}

fn save_sessions(sessions: &HashMap<String, Session>) {
    let path = sessions_path();
    if let Some(dir) = path.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    let tmp = path.with_extension("json.tmp");
    if std::fs::write(&tmp, serde_json::to_vec(sessions).unwrap_or_default()).is_ok() {
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = std::fs::set_permissions(&tmp, std::fs::Permissions::from_mode(0o600));
        }
        let _ = std::fs::rename(&tmp, &path);
    }
    *SESSIONS_SAVED.lock().unwrap_or_else(|e| e.into_inner()) = now_secs();
}

/// `PS5UPLOAD_NAS_LOGIN=1`: the API needs a DSM administrator's sign-in.
pub(crate) fn enabled() -> bool {
    std::env::var("PS5UPLOAD_NAS_LOGIN")
        .map(|v| {
            let v = v.trim();
            v == "1" || v.eq_ignore_ascii_case("true") || v.eq_ignore_ascii_case("yes")
        })
        .unwrap_or(false)
}

/// `PS5UPLOAD_DSM_URL`, when set.
fn env_dsm_url() -> Option<String> {
    std::env::var("PS5UPLOAD_DSM_URL")
        .ok()
        .map(|v| v.trim().trim_end_matches('/').to_string())
        .filter(|v| !v.is_empty())
}

// ─── Where DSM is ────────────────────────────────────────────────────────────
//
// In order: the address saved in the app (Finder → DSM settings, administrators only), the one
// given in the package's install wizard, PS5UPLOAD_DSM_URL, the ports DSM itself is set to
// (/etc/synoinfo.conf on the NAS, read through the read-only mount), then DSM's defaults.

/// DSM's address: host, port (None: the one DSM is set to) and http or https.
#[derive(serde::Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub(crate) struct DsmConfig {
    #[serde(default)]
    pub host: String,
    #[serde(default)]
    pub port: Option<u16>,
    #[serde(default)]
    pub https: bool,
}

const PACKAGE: &str = "ps5upload-fork";

/// A file of the NAS, as the container sees it: `rel` is its path on the NAS (`etc/synoinfo.conf`).
/// The NAS is mounted at `nas_root()`, where an absolute link (`/var/packages/x/var` →
/// `/volume1/@appdata/x`) would point into the container: each link is followed under the mount.
fn nas_path(rel: &str) -> Option<std::path::PathBuf> {
    use std::collections::VecDeque;
    let root = std::path::PathBuf::from(nas_root()?);
    let mut cur = std::path::PathBuf::new();
    let mut parts: VecDeque<String> = rel
        .split('/')
        .filter(|p| !p.is_empty())
        .map(str::to_string)
        .collect();
    let mut hops = 0;
    while let Some(part) = parts.pop_front() {
        if part == "." {
            continue;
        }
        if part == ".." {
            cur.pop();
            continue;
        }
        let next = cur.join(&part);
        let here = root.join(&next);
        let meta = std::fs::symlink_metadata(&here).ok()?;
        if meta.file_type().is_symlink() {
            hops += 1;
            if hops > 16 {
                return None;
            }
            let target = std::fs::read_link(&here).ok()?;
            let target = target.to_string_lossy().to_string();
            if target.starts_with('/') {
                cur = std::path::PathBuf::new();
            }
            let mut fresh: VecDeque<String> = target
                .split('/')
                .filter(|p| !p.is_empty())
                .map(str::to_string)
                .collect();
            fresh.extend(parts.drain(..));
            parts = fresh;
        } else {
            cur = next;
        }
    }
    Some(root.join(cur))
}

fn read_nas_file(rel: &str) -> Option<String> {
    std::fs::read_to_string(nas_path(rel)?).ok()
}

/// The HTTP and HTTPS ports DSM is set to (Control Panel → Login Portal), from its own settings.
pub(crate) fn dsm_ports() -> (Option<u16>, Option<u16>) {
    let text = read_nas_file("etc/synoinfo.conf")
        .or_else(|| read_nas_file("etc.defaults/synoinfo.conf"))
        .unwrap_or_default();
    let get = |key: &str| {
        text.lines()
            .filter_map(|l| l.split_once('='))
            .find(|(k, _)| k.trim() == key)
            .and_then(|(_, v)| v.trim().trim_matches('"').parse::<u16>().ok())
            .filter(|p| *p > 0)
    };
    (get("admin_port"), get("secure_admin_port"))
}

fn app_config_path() -> std::path::PathBuf {
    let home = std::env::var("HOME").unwrap_or_else(|_| "/data".into());
    std::path::Path::new(&home)
        .join(".ps5upload")
        .join("nas-dsm.json")
}

fn read_config(text: &str) -> Option<DsmConfig> {
    let c: DsmConfig = serde_json::from_str(text).ok()?;
    if c.host.trim().is_empty() && c.port.is_none() {
        return None;
    }
    Some(c)
}

/// The address saved in the app.
fn app_config() -> Option<DsmConfig> {
    read_config(&std::fs::read_to_string(app_config_path()).ok()?)
}

/// The address given in the package's install wizard (scripts/postinst writes it).
fn wizard_config() -> Option<DsmConfig> {
    read_config(&read_nas_file(&format!(
        "var/packages/{PACKAGE}/var/dsm.conf"
    ))?)
}

fn config_url(c: &DsmConfig) -> String {
    let host = if c.host.trim().is_empty() {
        "127.0.0.1".to_string()
    } else {
        c.host.trim().to_string()
    };
    let host = if host.contains(':') && !host.starts_with('[') {
        format!("[{host}]")
    } else {
        host
    };
    let (http, https) = dsm_ports();
    let port = c.port.unwrap_or(if c.https {
        https.unwrap_or(5001)
    } else {
        http.unwrap_or(5000)
    });
    format!("{}://{host}:{port}", if c.https { "https" } else { "http" })
}

/// Every address to try, in order, with where it comes from.
pub(crate) fn dsm_candidates() -> Vec<(String, &'static str)> {
    let mut out: Vec<(String, &'static str)> = Vec::new();
    let mut push = |url: String, from: &'static str| {
        if !out.iter().any(|(u, _)| *u == url) {
            out.push((url, from));
        }
    };
    if let Some(c) = app_config() {
        push(config_url(&c), "app");
    }
    if let Some(c) = wizard_config() {
        push(config_url(&c), "install");
    }
    if let Some(u) = env_dsm_url() {
        push(u, "env");
    }
    let (http, https) = dsm_ports();
    if let Some(p) = https {
        push(format!("https://127.0.0.1:{p}"), "dsm");
    }
    if let Some(p) = http {
        push(format!("http://127.0.0.1:{p}"), "dsm");
    }
    push("https://127.0.0.1:5001".into(), "default");
    push("http://127.0.0.1:5000".into(), "default");
    out
}

/// Where the NAS is mounted in the container (`PS5UPLOAD_NAS_ROOT`), when it is a folder.
pub(crate) fn nas_root() -> Option<String> {
    let root = std::env::var("PS5UPLOAD_NAS_ROOT").ok()?;
    let root = root.trim().trim_end_matches('/').to_string();
    if root.is_empty() || !std::path::Path::new(&root).is_dir() {
        return None;
    }
    Some(root)
}

/// IPs that never need the sign-in (`PS5UPLOAD_NAS_LOGIN_EXEMPT`, comma separated), e.g. the PS5.
fn exempt(peer: std::net::IpAddr) -> bool {
    std::env::var("PS5UPLOAD_NAS_LOGIN_EXEMPT")
        .unwrap_or_default()
        .split(',')
        .filter_map(|s| s.trim().parse::<std::net::IpAddr>().ok())
        .any(|ip| ip == peer)
}

// ─── Volumes ─────────────────────────────────────────────────────────────────

/// One storage place of the NAS: a volume (`volume1`), or a USB / eSATA disk's share.
#[derive(serde::Serialize, Clone)]
pub(crate) struct NasVolume {
    /// Folder name on the NAS (`volume1`, `usbshare1`).
    pub name: String,
    /// What the Finder shows (`Volume 1`, `USB 1`).
    pub label: String,
    /// Path in the container, as the rest of the API takes it.
    pub path: String,
    /// "volume", "usb" or "esata".
    pub kind: String,
    pub free_bytes: Option<u64>,
}

fn number_after(name: &str, prefix: &str) -> Option<u32> {
    name.strip_prefix(prefix)
        .filter(|rest| !rest.is_empty() && rest.chars().all(|c| c.is_ascii_digit()))
        .and_then(|rest| rest.parse().ok())
}

/// The NAS's volumes, in order: `volumeN`, then the shares of USB and eSATA disks
/// (`volumeUSB1/usbshare`, `volumeSATA1/satashare`…).
pub(crate) fn volumes() -> Vec<NasVolume> {
    let Some(root) = nas_root() else {
        return Vec::new();
    };
    let Ok(rd) = std::fs::read_dir(&root) else {
        return Vec::new();
    };
    let mut names: Vec<String> = rd
        .filter_map(|e| e.ok())
        .filter(|e| e.file_type().map(|t| t.is_dir()).unwrap_or(false))
        .filter_map(|e| e.file_name().into_string().ok())
        .collect();
    names.sort();

    let mut out = Vec::new();
    let mut plain: Vec<(u32, String)> = names
        .iter()
        .filter_map(|n| number_after(n, "volume").map(|k| (k, n.clone())))
        .collect();
    plain.sort();
    for (k, n) in plain {
        let path = format!("{root}/{n}");
        out.push(NasVolume {
            label: format!("Volume {k}"),
            free_bytes: ps5upload_fpkg::build::free_bytes(std::path::Path::new(&path)),
            name: n,
            path,
            kind: "volume".into(),
        });
    }
    for (prefix, kind, label) in [
        ("volumeUSB", "usb", "USB"),
        ("volumeSATA", "esata", "eSATA"),
    ] {
        let mut disks: Vec<(u32, String)> = names
            .iter()
            .filter_map(|n| number_after(n, prefix).map(|k| (k, n.clone())))
            .collect();
        disks.sort();
        for (k, n) in disks {
            let disk = format!("{root}/{n}");
            let Ok(shares) = std::fs::read_dir(&disk) else {
                continue;
            };
            let mut shares: Vec<String> = shares
                .filter_map(|e| e.ok())
                .filter(|e| e.file_type().map(|t| t.is_dir()).unwrap_or(false))
                .filter_map(|e| e.file_name().into_string().ok())
                .filter(|s| !s.starts_with('@') && !s.starts_with('.'))
                .collect();
            shares.sort();
            let many = shares.len() > 1;
            for (i, s) in shares.into_iter().enumerate() {
                let path = format!("{disk}/{s}");
                out.push(NasVolume {
                    label: if many {
                        format!("{label} {k}-{}", i + 1)
                    } else {
                        format!("{label} {k}")
                    },
                    free_bytes: ps5upload_fpkg::build::free_bytes(std::path::Path::new(&path)),
                    name: s,
                    path,
                    kind: kind.into(),
                });
            }
        }
    }
    out
}

/// The volumes' paths, for the in-app pickers' roots (`local_fs::storage_roots`).
pub(crate) fn volume_paths() -> Vec<String> {
    volumes().into_iter().map(|v| v.path).collect()
}

// ─── Sessions ────────────────────────────────────────────────────────────────

fn new_token() -> Option<String> {
    let mut b = [0u8; 32];
    getrandom::fill(&mut b).ok()?;
    Some(b.iter().map(|x| format!("{x:02x}")).collect())
}

fn cookie_token(headers: &HeaderMap) -> Option<String> {
    headers
        .get_all(header::COOKIE)
        .iter()
        .filter_map(|v| v.to_str().ok())
        .flat_map(|v| v.split(';'))
        .filter_map(|pair| pair.trim().split_once('='))
        .find(|(k, _)| k.trim() == COOKIE)
        .map(|(_, v)| v.trim().to_string())
        .filter(|v| !v.is_empty())
}

/// The signed-in administrator for these headers, if the session is still valid.
pub(crate) fn session_user(headers: &HeaderMap) -> Option<String> {
    let token = cookie_token(headers)?;
    let key = token_hash(&token);
    let mut sessions = SESSIONS.lock().unwrap_or_else(|e| e.into_inner());
    let now = now_secs();
    let before = sessions.len();
    sessions.retain(|_, s| s.expires > now);
    let mut dirty = sessions.len() != before;
    let user = match sessions.get_mut(&key) {
        Some(s) => {
            s.expires = now + SESSION_TTL.as_secs();
            Some(s.user.clone())
        }
        None => None,
    };
    // Write the pushed-back ends now and then, not on every request.
    let saved = *SESSIONS_SAVED.lock().unwrap_or_else(|e| e.into_inner());
    if user.is_some() && now.saturating_sub(saved) > 10 * 60 {
        dirty = true;
    }
    if dirty {
        save_sessions(&sessions);
    }
    user
}

fn cookie_header(token: &str, max_age: u64) -> HeaderValue {
    HeaderValue::from_str(&format!(
        "{COOKIE}={token}; Path=/; HttpOnly; SameSite=Lax; Max-Age={max_age}"
    ))
    .unwrap_or_else(|_| HeaderValue::from_static("ps5uf_session=; Path=/; Max-Age=0"))
}

// ─── DSM sign-in ─────────────────────────────────────────────────────────────

/// Why DSM refused, in words for the sign-in sheet (Italian first: the author's users).
struct Refusal {
    code: i64,
    message: String,
    otp_required: bool,
}

fn refusal(code: i64) -> Refusal {
    let message = match code {
        400 => "Nome utente o password errati. / Wrong user name or password.",
        401 => "Questo account DSM è disattivato. / This DSM account is disabled.",
        402 => "DSM nega l'accesso a questo account. / DSM denies access to this account.",
        403 => {
            "Serve il codice della verifica in due passaggi. / Enter your 2-step verification code."
        }
        404 => "Codice di verifica errato. / Wrong verification code.",
        406 => {
            "Questo account deve attivare la verifica in due passaggi in DSM. / Set up 2-step verification in DSM first."
        }
        407 => {
            "DSM ha bloccato questo indirizzo dopo troppi tentativi. / DSM blocked this address after too many attempts."
        }
        408 | 409 | 410 => {
            "La password è scaduta: cambiala in DSM. / The password has expired: change it in DSM."
        }
        -1 => {
            "Questo account non è un amministratore del NAS. / This account is not a NAS administrator."
        }
        -2 => "Non riesco a contattare DSM sul NAS. / Can't reach DSM on the NAS.",
        _ => "DSM ha rifiutato l'accesso. / DSM refused the sign-in.",
    };
    Refusal {
        code,
        message: if code > 0 {
            format!("{message} (codice DSM {code})")
        } else {
            message.to_string()
        },
        otp_required: code == 403,
    }
}

fn dsm_agent(url: &str) -> ureq::Agent {
    // DSM on the NAS itself often answers https with its own self-signed certificate (or
    // redirects http to it): verification is skipped only for the NAS's own loopback address.
    let local = lan_address(url);
    ureq::Agent::config_builder()
        .timeout_global(Some(DSM_TIMEOUT))
        .http_status_as_error(false)
        .max_redirects(0)
        .tls_config(
            ureq::tls::TlsConfig::builder()
                .disable_verification(local)
                .build(),
        )
        .build()
        .into()
}

/// True for an address on the NAS itself or the home network (DSM there has its own, self-signed
/// certificate). A name on the internet keeps the normal certificate check.
fn lan_address(url: &str) -> bool {
    let rest = url.split_once("://").map(|(_, r)| r).unwrap_or(url);
    let authority = rest.split('/').next().unwrap_or("");
    let host = if let Some(b) = authority.strip_prefix('[') {
        b.split(']').next().unwrap_or("")
    } else {
        authority
            .rsplit_once(':')
            .map(|(h, _)| h)
            .unwrap_or(authority)
    };
    if host.eq_ignore_ascii_case("localhost") || host.ends_with(".local") {
        return true;
    }
    match host.parse::<std::net::IpAddr>() {
        Ok(std::net::IpAddr::V4(ip)) => ip.is_loopback() || ip.is_private() || ip.is_link_local(),
        Ok(std::net::IpAddr::V6(ip)) => {
            ip.is_loopback()
                || (ip.segments()[0] & 0xfe00) == 0xfc00
                || (ip.segments()[0] & 0xffc0) == 0xfe80
        }
        Err(_) => false,
    }
}

fn read_json(
    resp: Result<ureq::http::Response<ureq::Body>, ureq::Error>,
) -> Result<Value, Refusal> {
    let mut resp = resp.map_err(|_| refusal(-2))?;
    let text = resp
        .body_mut()
        .with_config()
        .limit(4 << 20)
        .read_to_string()
        .map_err(|_| refusal(-2))?;
    serde_json::from_str(&text).map_err(|_| refusal(-2))
}

/// True when `v` holds `user` as a `name` anywhere (the members list of a group).
fn lists_user(v: &Value, user: &str) -> bool {
    match v {
        Value::Object(m) => {
            m.get("name")
                .and_then(|n| n.as_str())
                .is_some_and(|n| n.eq_ignore_ascii_case(user))
                || m.values().any(|x| lists_user(x, user))
        }
        Value::Array(a) => a.iter().any(|x| lists_user(x, user)),
        _ => false,
    }
}

/// Where to reach DSM's web API on the NAS: the configured address, then DSM's HTTPS port on the
/// NAS itself (an http address that DSM redirects to https, or a NAS that only answers https).
fn dsm_bases() -> Vec<String> {
    dsm_candidates().into_iter().map(|(u, _)| u).collect()
}

/// True when `base` answers like DSM's web API (no sign-in needed for this query).
fn dsm_answers(base: &str) -> bool {
    // Any answer in DSM's shape (JSON with `success`, true or false) means DSM is there: the
    // public SYNO.API.Info query first, then the sign-in CGI with no account.
    let agent = dsm_agent(base);
    let shaped =
        |r| matches!(read_json(r), Ok(v) if v.get("success").is_some_and(|b| b.is_boolean()));
    shaped(
        agent
            .get(&format!("{base}/webapi/query.cgi"))
            .query("api", "SYNO.API.Info")
            .query("version", "1")
            .query("method", "query")
            .query("query", "SYNO.API.Auth")
            .call(),
    ) || shaped(
        agent
            .get(&format!("{base}/webapi/auth.cgi"))
            .query("api", "SYNO.API.Auth")
            .query("version", "6")
            .query("method", "login")
            .call(),
    )
}

/// One sign-in to DSM, as DSM's own web page does it (`auth.cgi`, session `webui`).
/// `Err(code -2)`: this address did not answer like DSM (try the next one).
fn dsm_login(
    agent: &ureq::Agent,
    base: &str,
    user: &str,
    password: &str,
    otp: Option<&str>,
) -> Result<(String, String), Refusal> {
    let mut last = refusal(-2);
    for cgi in ["auth.cgi", "entry.cgi"] {
        let url = format!("{base}/webapi/{cgi}");
        let mut form: Vec<(&str, &str)> = vec![
            ("api", "SYNO.API.Auth"),
            ("version", "6"),
            ("method", "login"),
            ("account", user),
            ("passwd", password),
            ("session", "webui"),
            ("format", "sid"),
            ("enable_syno_token", "yes"),
        ];
        if let Some(code) = otp.filter(|c| !c.trim().is_empty()) {
            form.push(("otp_code", code.trim()));
        }
        let login = match read_json(agent.post(&url).send_form(form)) {
            Ok(v) => v,
            Err(r) => {
                last = r;
                continue;
            }
        };
        if login["success"].as_bool() == Some(true) {
            let sid = login["data"]["sid"]
                .as_str()
                .unwrap_or_default()
                .to_string();
            let token = login["data"]["synotoken"]
                .as_str()
                .unwrap_or_default()
                .to_string();
            if !sid.is_empty() {
                return Ok((sid, token));
            }
            last = refusal(0);
            continue;
        }
        let code = login["error"]["code"].as_i64().unwrap_or(0);
        // 102/103/104: this CGI does not know the API or version; the other one may.
        if matches!(code, 102..=104) {
            last = refusal(code);
            continue;
        }
        return Err(refusal(code));
    }
    Err(last)
}

/// True when the session belongs to a DSM administrator. Two checks, either is enough:
/// the `administrators` group lists the user, or the session may list DSM's users (only an
/// administrator may). Returns the DSM error codes seen, for the message when both fail.
fn dsm_is_admin(
    agent: &ureq::Agent,
    base: &str,
    sid: &str,
    token: &str,
    user: &str,
) -> (bool, String) {
    let entry = format!("{base}/webapi/entry.cgi");
    let mut seen = Vec::new();

    let members = read_json(
        agent
            .get(&entry)
            .header("X-SYNO-TOKEN", token)
            .query("api", "SYNO.Core.Group.Member")
            .query("version", "1")
            .query("method", "list")
            .query("group", "administrators")
            .query("ingroup", "true")
            .query("offset", "0")
            .query("limit", "-1")
            .query("_sid", sid)
            .query("SynoToken", token)
            .call(),
    );
    match &members {
        Ok(v) if v["success"].as_bool() == Some(true) => {
            if lists_user(&v["data"], user) {
                return (true, String::new());
            }
            seen.push("gruppo: utente non presente".to_string());
        }
        Ok(v) => seen.push(format!(
            "gruppo {}",
            v["error"]["code"].as_i64().unwrap_or(0)
        )),
        Err(_) => seen.push("gruppo: nessuna risposta".to_string()),
    }

    let users = read_json(
        agent
            .get(&entry)
            .header("X-SYNO-TOKEN", token)
            .query("api", "SYNO.Core.User")
            .query("version", "1")
            .query("method", "list")
            .query("offset", "0")
            .query("limit", "1")
            .query("_sid", sid)
            .query("SynoToken", token)
            .call(),
    );
    match &users {
        Ok(v) if v["success"].as_bool() == Some(true) => return (true, String::new()),
        Ok(v) => seen.push(format!(
            "utenti {}",
            v["error"]["code"].as_i64().unwrap_or(0)
        )),
        Err(_) => seen.push("utenti: nessuna risposta".to_string()),
    }
    (false, seen.join(", "))
}

/// Signs in to DSM, checks that the account is a DSM administrator, signs out.
fn dsm_verify_admin(user: &str, password: &str, otp: Option<&str>) -> Result<(), Refusal> {
    let mut last = refusal(-2);
    for base in dsm_bases() {
        let agent = dsm_agent(&base);
        let (sid, token) = match dsm_login(&agent, &base, user, password, otp) {
            Ok(v) => v,
            // This address is not DSM (or not reachable): the next one.
            Err(r) if r.code == -2 => {
                crate::log_warn!("NAS sign-in: no DSM answer at {base}");
                last = r;
                continue;
            }
            Err(r) => {
                crate::log_warn!("NAS sign-in: DSM at {base} refused {user}: code {}", r.code);
                return Err(r);
            }
        };
        let (admin, detail) = dsm_is_admin(&agent, &base, &sid, &token, user);
        let _ = agent
            .get(&format!("{base}/webapi/auth.cgi"))
            .query("api", "SYNO.API.Auth")
            .query("version", "6")
            .query("method", "logout")
            .query("session", "webui")
            .query("_sid", &sid)
            .call();
        if admin {
            return Ok(());
        }
        crate::log_warn!(
            "NAS sign-in: {user} signed in to DSM at {base} but is not an administrator ({detail})"
        );
        let mut r = refusal(-1);
        r.message = format!("{} (DSM: {detail})", r.message);
        return Err(r);
    }
    let mut r = last;
    r.message = format!("{} (provati: {})", r.message, dsm_bases().join(", "));
    Err(r)
}

// ─── HTTP ────────────────────────────────────────────────────────────────────

#[derive(Deserialize)]
struct LoginReq {
    username: String,
    password: String,
    #[serde(default)]
    otp_code: Option<String>,
}

async fn status(headers: HeaderMap) -> impl IntoResponse {
    let user = session_user(&headers);
    Json(json!({
        "enabled": enabled(),
        "unlocked": !enabled() || user.is_some(),
        "user": user,
        "nas": nas_root().is_some(),
    }))
}

async fn login(Json(req): Json<LoginReq>) -> Response {
    let user = req.username.trim().to_string();
    if user.is_empty() || req.password.is_empty() {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({"ok": false, "error": "Inserisci nome utente e password. / Enter user name and password."})),
        )
            .into_response();
    }
    let (u, p, o) = (user.clone(), req.password, req.otp_code);
    let verdict = tokio::task::spawn_blocking(move || dsm_verify_admin(&u, &p, o.as_deref()))
        .await
        .unwrap_or_else(|_| Err(refusal(-2)));
    match verdict {
        Ok(()) => {
            let Some(token) = new_token() else {
                return (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    Json(json!({"ok": false, "error": "random source unavailable"})),
                )
                    .into_response();
            };
            {
                let mut sessions = SESSIONS.lock().unwrap_or_else(|e| e.into_inner());
                sessions.insert(
                    token_hash(&token),
                    Session {
                        user: user.clone(),
                        expires: now_secs() + SESSION_TTL.as_secs(),
                    },
                );
                save_sessions(&sessions);
            }
            crate::log_warn!("NAS sign-in: administrator {user} unlocked the app");
            let mut resp = Json(json!({"ok": true, "user": user})).into_response();
            resp.headers_mut().insert(
                header::SET_COOKIE,
                cookie_header(&token, SESSION_TTL.as_secs()),
            );
            resp
        }
        Err(r) => {
            // Slow down guessing; DSM also blocks an address after repeated failures.
            tokio::time::sleep(Duration::from_millis(1200)).await;
            let status = if r.code == -2 {
                StatusCode::BAD_GATEWAY
            } else {
                StatusCode::UNAUTHORIZED
            };
            (
                status,
                Json(json!({
                    "ok": false,
                    "error": r.message,
                    "code": r.code,
                    "otp_required": r.otp_required,
                })),
            )
                .into_response()
        }
    }
}

async fn logout(headers: HeaderMap) -> Response {
    if let Some(token) = cookie_token(&headers) {
        let mut sessions = SESSIONS.lock().unwrap_or_else(|e| e.into_inner());
        sessions.remove(&token_hash(&token));
        save_sessions(&sessions);
    }
    let mut resp = Json(json!({"ok": true})).into_response();
    resp.headers_mut()
        .insert(header::SET_COOKIE, cookie_header("", 0));
    resp
}

#[derive(Deserialize)]
struct DsmSettingsReq {
    #[serde(default)]
    host: String,
    #[serde(default)]
    port: Option<u16>,
    #[serde(default)]
    https: bool,
    /// Forget the address saved in the app (back to the install wizard's or the automatic one).
    #[serde(default)]
    reset: bool,
}

async fn dsm_settings_get() -> Response {
    let out = tokio::task::spawn_blocking(|| {
        let (http, https) = dsm_ports();
        json!({
            "app": app_config(),
            "install": wizard_config(),
            "detected": {"http": http, "https": https},
            "candidates": dsm_candidates()
                .into_iter()
                .map(|(url, from)| json!({"url": url, "from": from}))
                .collect::<Vec<_>>(),
        })
    })
    .await
    .unwrap_or_else(|e| json!({"error": e.to_string()}));
    Json(out).into_response()
}

async fn dsm_settings_set(Json(req): Json<DsmSettingsReq>) -> Response {
    let path = app_config_path();
    if req.reset {
        let _ = std::fs::remove_file(&path);
        return Json(json!({"ok": true, "reset": true})).into_response();
    }
    let host = req.host.trim().to_string();
    let valid_host = host.is_empty()
        || (host.len() < 256
            && host
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | ':' | '[' | ']')));
    if !valid_host || req.port == Some(0) {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({"ok": false, "error": "Indirizzo o porta non validi. / Invalid address or port."})),
        )
            .into_response();
    }
    let cfg = DsmConfig {
        host,
        port: req.port,
        https: req.https,
    };
    let url = config_url(&cfg);
    let probe = url.clone();
    let answers = tokio::task::spawn_blocking(move || dsm_answers(&probe))
        .await
        .unwrap_or(false);
    if !answers {
        return (
            StatusCode::BAD_GATEWAY,
            Json(json!({
                "ok": false,
                "url": url,
                "error": format!("DSM non risponde a {url}. Controlla indirizzo, porta e HTTPS. / DSM does not answer at {url}."),
            })),
        )
            .into_response();
    }
    if let Some(dir) = path.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    match std::fs::write(&path, serde_json::to_vec_pretty(&cfg).unwrap_or_default()) {
        Ok(()) => {
            crate::log_warn!("NAS sign-in: DSM address set in the app to {url}");
            Json(json!({"ok": true, "url": url})).into_response()
        }
        Err(e) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({"ok": false, "error": e.to_string()})),
        )
            .into_response(),
    }
}

async fn list_volumes() -> Response {
    match tokio::task::spawn_blocking(volumes).await {
        Ok(v) => Json(v).into_response(),
        Err(e) => (StatusCode::INTERNAL_SERVER_ERROR, format!("{e}")).into_response(),
    }
}

pub(crate) fn router() -> Router {
    Router::new()
        .route("/api/nas/status", get(status))
        .route("/api/nas/login", post(login))
        .route("/api/nas/logout", post(logout))
        .route("/api/nas/volumes", get(list_volumes))
        .route("/api/nas/dsm", get(dsm_settings_get).post(dsm_settings_set))
}

/// Paths that need a session when the sign-in is on: the API and the MCP endpoint.
fn needs_session(path: &str) -> bool {
    if matches!(
        path,
        "/api/nas/status" | "/api/nas/login" | "/api/nas/logout"
        // Play Together's public hub data, which the page asks for without cookies on purpose
        // (read-only proxies: a code lookup, the open rooms, the hub's status). No NAS data.
        | "/api/join/self/find"
        | "/api/join/rooms"
        | "/api/join/hub-status"
    ) {
        return false;
    }
    if crate::off_loopback_public_path(path) {
        return false;
    }
    path.starts_with("/api/") || path == "/mcp" || path.starts_with("/mcp/")
}

/// The lock: inside the loopback guard, so it sees only peers that guard already let in.
/// Says in the container log why a request was refused (once a minute per path), so a sign-out
/// can be explained: no cookie (a request the page sent without it) or an unknown session.
fn note_refusal(path: &str, peer: std::net::IpAddr, had_cookie: bool) {
    static LAST: LazyLock<Mutex<HashMap<String, u64>>> =
        LazyLock::new(|| Mutex::new(HashMap::new()));
    let now = now_secs();
    let mut last = LAST.lock().unwrap_or_else(|e| e.into_inner());
    if last.get(path).is_some_and(|t| now.saturating_sub(*t) < 60) {
        return;
    }
    if last.len() > 512 {
        last.clear();
    }
    last.insert(path.to_string(), now);
    let why = if had_cookie {
        "session unknown or expired"
    } else {
        "no session cookie"
    };
    crate::log_warn!("NAS lock: refused {path} from {peer}: {why}");
}

pub(crate) async fn gate(
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    req: Request,
    next: Next,
) -> Response {
    if !enabled() || peer.ip().is_loopback() || exempt(peer.ip()) {
        return next.run(req).await;
    }
    let path = crate::api_errors::request_path(&req);
    if !needs_session(&path) || session_user(req.headers()).is_some() {
        return next.run(req).await;
    }
    note_refusal(&path, peer.ip(), cookie_token(req.headers()).is_some());
    (
        StatusCode::UNAUTHORIZED,
        Json(json!({
            "error": "nas_login_required",
            "message": "Accedi con un account amministratore del NAS. / Sign in with a NAS administrator account.",
        })),
    )
        .into_response()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_the_user_in_a_members_list() {
        let v =
            json!({"offset":0,"total":2,"users":[{"name":"admin"},{"name":"Savio","uid":1026}]});
        assert!(lists_user(&v, "savio"));
        assert!(!lists_user(&v, "guest"));
    }

    #[test]
    fn reads_the_session_cookie() {
        let mut h = HeaderMap::new();
        h.insert(
            header::COOKIE,
            HeaderValue::from_static("a=1; ps5uf_session=abc ; b=2"),
        );
        assert_eq!(cookie_token(&h).as_deref(), Some("abc"));
    }

    #[test]
    fn lan_addresses_skip_the_certificate_check_only_at_home() {
        assert!(lan_address("https://127.0.0.1:5001"));
        assert!(lan_address("https://192.168.1.10:5051"));
        assert!(lan_address("https://[fd00::1]:5001"));
        assert!(lan_address("https://diskstation.local:5001"));
        assert!(!lan_address("https://nas.example.com:5001"));
        assert!(!lan_address("https://8.8.8.8"));
    }

    #[test]
    fn volume_numbers() {
        assert_eq!(number_after("volume12", "volume"), Some(12));
        assert_eq!(number_after("volumeUSB1", "volume"), None);
        assert_eq!(number_after("volumeUSB1", "volumeUSB"), Some(1));
    }

    #[test]
    fn the_api_is_locked_but_pages_and_sign_in_are_not() {
        assert!(needs_session("/api/local/list-dir"));
        assert!(needs_session("/mcp"));
        assert!(!needs_session("/api/nas/login"));
        assert!(!needs_session("/api/join/rooms"));
        assert!(!needs_session("/pkg-host/abc/x.pkg"));
        assert!(!needs_session("/assets/index.js"));
        assert!(!needs_session("/"));
    }
}
