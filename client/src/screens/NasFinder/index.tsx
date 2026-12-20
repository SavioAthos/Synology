// Finder (/nas): the NAS's volumes and folders, like the Finder on a Mac — sidebar with volumes
// and favourites, back/forward, path bar, list or icon view, search, an info pane and
// "Send to PS5". PS5Upload Fork by Savio — Created by Savio™.

import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import {
  ChevronLeft,
  ChevronRight,
  Disc3,
  Eye,
  EyeOff,
  File,
  FileArchive,
  Folder,
  FolderOpen,
  Gamepad2,
  HardDrive,
  Image,
  LayoutGrid,
  List,
  Lock,
  Package,
  Plus,
  RefreshCw,
  Server,
  Settings,
  Search,
  Send,
  Star,
  StarOff,
  Usb,
  X,
} from "lucide-react";

import {
  fetchDsmSettings,
  fetchVolumes,
  formatBytes,
  listFolder,
  nasLogout,
  saveDsmSettings,
  useNasLock,
  type DsmSettings,
  type NasEntry,
  type NasVolume,
} from "../../lib/nasAccess";
import { parseRemotePath, remotePath } from "../../lib/remotePath";
import { useConnectionsStore } from "../../state/connections";
import { useUploadStore } from "../../state/upload";
import { useLangStore } from "../../state/lang";
import { SavioSignature } from "../../components/SavioSignature";

const FAV_KEY = "savio.finder.favourites";
const VIEW_KEY = "savio.finder.view";

const T = {
  it: {
    title: "Finder",
    volumes: "Volumi",
    favourites: "Preferiti",
    noFav: "Aggiungi una cartella con la stella",
    search: "Cerca in questa cartella",
    name: "Nome",
    date: "Data di modifica",
    size: "Dimensione",
    kind: "Tipo",
    folder: "Cartella",
    file: "File",
    items: (n: number) => `${n} ${n === 1 ? "elemento" : "elementi"}`,
    free: (s: string) => `${s} disponibili`,
    send: "Invia alla PS5",
    sending: "Apertura…",
    hidden: "File nascosti",
    lock: "Blocca",
    empty: "Questa cartella è vuota",
    noVolumes: "Nessun volume trovato. Il pacchetto Synology monta il NAS in /nas.",
    pick: "Seleziona un file o una cartella",
    refresh: "Aggiorna",
    back: "Indietro",
    forward: "Avanti",
    addFav: "Aggiungi ai preferiti",
    removeFav: "Togli dai preferiti",
    signed: (u: string) => `Accesso come ${u}`,
    otherNas: "Altri NAS",
    addNas: "Aggiungi NAS",
    noOtherNas: "Aggiungi un altro NAS (SMB, SFTP, FTP, WebDAV, NFS), anche remoto",
    dsm: "Impostazioni DSM",
    dsmTitle: "Dove risponde DSM",
    dsmBody: "Indirizzo e porta che l'app usa per controllare le credenziali di amministratore. Lascia vuota la porta per usare quella impostata in DSM.",
    host: "Indirizzo IP del NAS",
    port: "Porta di DSM",
    portAuto: (h: number | null, s: number | null) => `automatica (HTTP ${h ?? 5000}, HTTPS ${s ?? 5001})`,
    https: "Usa HTTPS",
    saveTest: "Prova e salva",
    reset: "Torna all'automatico",
    order: "Indirizzi provati, in ordine",
    saved: (u: string) => `Salvato: DSM risponde a ${u}`,
    close: "Chiudi",
    from: { app: "app", install: "installazione", env: "compose", dsm: "letto da DSM", default: "predefinito" } as Record<string, string>,
  },
  en: {
    title: "Finder",
    volumes: "Volumes",
    favourites: "Favourites",
    noFav: "Star a folder to add it",
    search: "Search this folder",
    name: "Name",
    date: "Date modified",
    size: "Size",
    kind: "Kind",
    folder: "Folder",
    file: "File",
    items: (n: number) => `${n} ${n === 1 ? "item" : "items"}`,
    free: (s: string) => `${s} available`,
    send: "Send to PS5",
    sending: "Opening…",
    hidden: "Hidden files",
    lock: "Lock",
    empty: "This folder is empty",
    noVolumes: "No volumes found. The Synology package mounts the NAS at /nas.",
    pick: "Select a file or a folder",
    refresh: "Refresh",
    back: "Back",
    forward: "Forward",
    addFav: "Add to favourites",
    removeFav: "Remove from favourites",
    signed: (u: string) => `Signed in as ${u}`,
    otherNas: "Other NAS",
    addNas: "Add a NAS",
    noOtherNas: "Add another NAS (SMB, SFTP, FTP, WebDAV, NFS), remote too",
    dsm: "DSM settings",
    dsmTitle: "Where DSM answers",
    dsmBody: "The address and port the app uses to check administrator credentials. Leave the port empty to use the one set in DSM.",
    host: "NAS IP address",
    port: "DSM port",
    portAuto: (h: number | null, s: number | null) => `automatic (HTTP ${h ?? 5000}, HTTPS ${s ?? 5001})`,
    https: "Use HTTPS",
    saveTest: "Test and save",
    reset: "Back to automatic",
    order: "Addresses tried, in order",
    saved: (u: string) => `Saved: DSM answers at ${u}`,
    close: "Close",
    from: { app: "app", install: "install", env: "compose", dsm: "read from DSM", default: "default" } as Record<string, string>,
  },
};

/** DSM's own folders on a volume (@appstore, @eaDir, #recycle…): hidden unless asked. */
function isSystemName(name: string): boolean {
  return name.startsWith("@") || name.startsWith("#") || name.startsWith(".") || name === "lost+found";
}

function extOf(name: string): string {
  const i = name.lastIndexOf(".");
  return i > 0 ? name.slice(i + 1).toLowerCase() : "";
}

type Strings = (typeof T)["it"];

/** Where DSM answers: the app's own setting (administrators only: the API is locked until sign-in). */
function DsmSettingsDialog({ x, onClose }: { x: Strings; onClose: () => void }) {
  const [info, setInfo] = useState<DsmSettings | null>(null);
  const [host, setHost] = useState("127.0.0.1");
  const [port, setPort] = useState("");
  const [https, setHttps] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const reload = useCallback(() => {
    fetchDsmSettings()
      .then((d) => {
        setInfo(d);
        const c = d.app ?? d.install;
        if (c) {
          setHost(c.host || "127.0.0.1");
          setPort(c.port ? String(c.port) : "");
          setHttps(c.https);
        }
      })
      .catch((e) => setMsg({ ok: false, text: String(e?.message ?? e) }));
  }, []);
  useEffect(reload, [reload]);

  const save = async () => {
    setBusy(true);
    setMsg(null);
    const n = Number(port);
    const r = await saveDsmSettings({
      host: host.trim(),
      port: port.trim() && n > 0 && n < 65536 ? n : null,
      https,
    });
    setBusy(false);
    setMsg(r.ok ? { ok: true, text: x.saved(r.url ?? "") } : { ok: false, text: r.error ?? "Errore" });
    if (r.ok) reload();
  };
  const reset = async () => {
    setBusy(true);
    await saveDsmSettings({ reset: true });
    setBusy(false);
    setMsg(null);
    reload();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
      <div className="savio-panel w-full max-w-md p-6">
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-lg font-bold">{x.dsmTitle}</h2>
          <button type="button" className="savio-tool" onClick={onClose} aria-label={x.close}>
            <X size={16} />
          </button>
        </div>
        <p className="mt-1 text-sm text-[var(--color-muted)]">{x.dsmBody}</p>
        <div className="mt-4 space-y-3">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[var(--color-muted)]">{x.host}</span>
            <input className="savio-field w-full" value={host} onChange={(e) => setHost(e.target.value)} />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[var(--color-muted)]">{x.port}</span>
            <input
              className="savio-field w-full"
              inputMode="numeric"
              value={port}
              placeholder={x.portAuto(info?.detected.http ?? null, info?.detected.https ?? null)}
              onChange={(e) => setPort(e.target.value.replace(/[^0-9]/g, "").slice(0, 5))}
            />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={https} onChange={(e) => setHttps(e.target.checked)} />
            {x.https}
          </label>
        </div>
        {msg && (
          <p
            role="status"
            className={`mt-3 flex items-start gap-2 text-sm ${msg.ok ? "text-[var(--color-good)]" : "text-[var(--color-bad)]"}`}
          >
            <span className={`savio-led mt-1.5 shrink-0 ${msg.ok ? "savio-led-green" : "savio-led-red"}`} aria-hidden />{" "}
            {msg.text}
          </p>
        )}
        {info && (
          <div className="mt-4">
            <div className="savio-finder-heading px-0">{x.order}</div>
            <ol className="space-y-0.5 text-xs text-[var(--color-muted)]">
              {info.candidates.map((c) => (
                <li key={c.url} className="flex justify-between gap-2">
                  <span className="font-mono">{c.url}</span>
                  <span>{x.from[c.from] ?? c.from}</span>
                </li>
              ))}
            </ol>
          </div>
        )}
        <div className="mt-5 flex items-center justify-between gap-2">
          <button type="button" className="savio-tool px-3 text-xs" disabled={busy} onClick={() => void reset()}>
            {x.reset}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void save()}
            className="savio-amber-button inline-flex min-h-9 items-center rounded-[10px] px-4 text-sm font-bold disabled:opacity-60"
          >
            {x.saveTest}
          </button>
        </div>
      </div>
    </div>
  );
}

function kindOf(e: NasEntry, x: (typeof T)["it"]): string {
  if (e.is_dir) return x.folder;
  const ext = extOf(e.name);
  return ext ? `${ext.toUpperCase()}` : x.file;
}

function EntryIcon({ e, size }: { e: NasEntry; size: number }) {
  const ext = extOf(e.name);
  if (e.is_dir) {
    if (/^(PPSA|CUSA)\d{5}/i.test(e.name)) return <Gamepad2 size={size} className="savio-ico-game" aria-hidden />;
    return <Folder size={size} className="savio-ico-folder" fill="currentColor" fillOpacity={0.18} aria-hidden />;
  }
  if (ext === "pkg") return <Package size={size} className="savio-ico-pkg" aria-hidden />;
  if (["zip", "rar", "7z", "tar", "gz"].includes(ext)) return <FileArchive size={size} className="savio-ico-archive" aria-hidden />;
  if (["ffpkg", "exfat", "img", "iso", "bin"].includes(ext)) return <Disc3 size={size} className="savio-ico-image" aria-hidden />;
  if (["png", "jpg", "jpeg", "gif", "webp", "bmp"].includes(ext)) return <Image size={size} className="savio-ico-picture" aria-hidden />;
  return <File size={size} className="savio-ico-file" aria-hidden />;
}

function loadFavs(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(FAV_KEY) || "[]");
    return Array.isArray(v) ? v.filter((p) => typeof p === "string") : [];
  } catch {
    return [];
  }
}

function saveFavs(f: string[]) {
  try {
    localStorage.setItem(FAV_KEY, JSON.stringify(f));
  } catch {
    // private window: favourites last this visit only
  }
}

function baseName(p: string): string {
  const parts = p.split("/").filter(Boolean);
  return parts[parts.length - 1] ?? p;
}

export default function NasFinderScreen() {
  const lang = useLangStore((s) => s.lang);
  const x = lang === "it" ? T.it : T.en;
  const navigate = useNavigate();
  const user = useNasLock((s) => s.status?.user ?? null);
  const lockEnabled = useNasLock((s) => !!s.status?.enabled);

  const [volumes, setVolumes] = useState<NasVolume[] | null>(null);
  const [volError, setVolError] = useState<string | null>(null);
  const [history, setHistory] = useState<string[]>([]);
  const [pos, setPos] = useState(-1);
  const [entries, setEntries] = useState<NasEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [showHidden, setShowHidden] = useState(false);
  const [selected, setSelected] = useState<NasEntry | null>(null);
  const [favs, setFavs] = useState<string[]>(loadFavs);
  const [view, setView] = useState<"list" | "icons">(() =>
    (typeof localStorage !== "undefined" && localStorage.getItem(VIEW_KEY) === "icons" ? "icons" : "list"),
  );
  const [sort, setSort] = useState<{ by: "name" | "date" | "size"; asc: boolean }>({ by: "name", asc: true });
  const [opening, setOpening] = useState(false);
  const [showDsm, setShowDsm] = useState(false);
  const connections = useConnectionsStore((st) => st.connections);
  const loadConnections = useConnectionsStore((st) => st.load);
  useEffect(() => {
    void loadConnections().catch(() => undefined);
  }, [loadConnections]);

  const current = pos >= 0 ? history[pos] : null;
  const remote = current ? parseRemotePath(current) : null;
  const server = remote ? connections.find((c) => c.id === remote.connectionId) ?? null : null;
  const volume = useMemo(
    () =>
      current && !remote && volumes
        ? [...volumes].sort((a, b) => b.path.length - a.path.length).find((v) => current === v.path || current.startsWith(`${v.path}/`)) ?? null
        : null,
    [current, volumes, remote],
  );

  const open = useCallback(
    (path: string) => {
      setHistory((h) => [...h.slice(0, pos + 1), path]);
      setPos((p) => p + 1);
      setSelected(null);
      setQuery("");
    },
    [pos],
  );

  useEffect(() => {
    fetchVolumes()
      .then((v) => {
        setVolumes(v);
        if (v.length && pos < 0) {
          setHistory([v[0].path]);
          setPos(0);
        }
      })
      .catch((e) => setVolError(String(e?.message ?? e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const load = useCallback(() => {
    if (!current) return;
    setLoading(true);
    setError(null);
    listFolder(current)
      .then(setEntries)
      .catch((e) => {
        setEntries([]);
        setError(String(e?.message ?? e));
      })
      .finally(() => setLoading(false));
  }, [current]);

  useEffect(load, [load]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = entries.filter((e) => (showHidden || !isSystemName(e.name)) && (!q || e.name.toLowerCase().includes(q)));
    const dir = sort.asc ? 1 : -1;
    return list.sort((a, b) => {
      if (a.is_dir !== b.is_dir) return a.is_dir ? -1 : 1;
      if (sort.by === "size") return (a.size - b.size) * dir;
      if (sort.by === "date") return (a.mtime - b.mtime) * dir;
      return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }) * dir;
    });
  }, [entries, query, showHidden, sort]);

  const crumbs = useMemo(() => {
    if (current && remote) {
      const out = [{ label: server?.name ?? remote.connectionId, path: remotePath(remote.connectionId, "/") }];
      let p = "";
      for (const r of remote.path.split("/").filter(Boolean)) {
        p = `${p}/${r}`;
        out.push({ label: r, path: remotePath(remote.connectionId, p) });
      }
      return out;
    }
    if (!current || !volume) return [] as { label: string; path: string }[];
    const rest = current.slice(volume.path.length).split("/").filter(Boolean);
    const out = [{ label: volume.label, path: volume.path }];
    let p = volume.path;
    for (const r of rest) {
      p = `${p}/${r}`;
      out.push({ label: r, path: p });
    }
    return out;
  }, [current, volume, remote, server]);

  const toggleFav = (path: string) => {
    const next = favs.includes(path) ? favs.filter((f) => f !== path) : [...favs, path];
    setFavs(next);
    saveFavs(next);
  };

  const setViewSaved = (v: "list" | "icons") => {
    setView(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      // not remembered
    }
  };

  const sendToPs5 = async (e: NasEntry) => {
    setOpening(true);
    try {
      const store = useUploadStore.getState();
      if (e.is_dir) await store.pickFolder(e.path);
      else await store.pickFile(e.path);
      navigate("/send");
    } finally {
      setOpening(false);
    }
  };

  const lock = async () => {
    await nasLogout();
    window.location.reload();
  };

  const sortBy = (by: "name" | "date" | "size") =>
    setSort((s) => (s.by === by ? { by, asc: !s.asc } : { by, asc: by === "name" }));

  const fmtDate = (t: number) =>
    t ? new Date(t * (t < 1e12 ? 1000 : 1)).toLocaleString(lang === "it" ? "it-IT" : undefined, { dateStyle: "short", timeStyle: "short" }) : "—";

  return (
    <div className="savio-finder flex h-full min-h-[34rem] flex-col p-3 md:p-5" data-testid="nas-finder">
      <div className="savio-panel flex min-h-0 flex-1 overflow-hidden">
        {/* Sidebar */}
        <aside className="savio-finder-side hidden w-56 shrink-0 flex-col gap-4 overflow-y-auto p-3 sm:flex">
          <div className="flex items-center gap-1.5 px-1 pt-1" aria-hidden>
            <span className="savio-dot savio-dot-red" />
            <span className="savio-dot savio-dot-amber" />
            <span className="savio-dot savio-dot-green" />
          </div>
          <section>
            <h2 className="savio-finder-heading">{x.volumes}</h2>
            {volError && <p className="px-2 text-xs text-[var(--color-bad)]">{volError}</p>}
            {volumes?.length === 0 && <p className="px-2 text-xs text-[var(--color-muted)]">{x.noVolumes}</p>}
            <ul className="space-y-0.5">
              {volumes?.map((v) => {
                const active = volume?.path === v.path;
                return (
                  <li key={v.path}>
                    <button
                      type="button"
                      onClick={() => open(v.path)}
                      className={`savio-finder-row ${active ? "is-active" : ""}`}
                      title={v.path}
                    >
                      {v.kind === "volume" ? <HardDrive size={16} aria-hidden /> : <Usb size={16} aria-hidden />}
                      <span className="min-w-0 flex-1 truncate text-start">{v.label}</span>
                      <span className={`savio-led ${active ? "savio-led-green" : ""}`} aria-hidden />
                    </button>
                    <div className="ps-8 pe-2 text-[0.625rem] text-[var(--color-muted)]">{x.free(formatBytes(v.free_bytes))}</div>
                  </li>
                );
              })}
            </ul>
          </section>
          <section>
            <h2 className="savio-finder-heading">{x.favourites}</h2>
            {favs.length === 0 && <p className="px-2 text-[0.6875rem] text-[var(--color-muted)]">{x.noFav}</p>}
            <ul className="space-y-0.5">
              {favs.map((f) => (
                <li key={f}>
                  <button
                    type="button"
                    onClick={() => open(f)}
                    className={`savio-finder-row ${current === f ? "is-active" : ""}`}
                    title={f}
                  >
                    <Star size={15} aria-hidden />
                    <span className="min-w-0 flex-1 truncate text-start">{baseName(f)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
          <section>
            <h2 className="savio-finder-heading">{x.otherNas}</h2>
            {connections.length === 0 && <p className="px-2 text-[0.6875rem] text-[var(--color-muted)]">{x.noOtherNas}</p>}
            <ul className="space-y-0.5">
              {connections.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => open(remotePath(c.id, c.start_path || "/"))}
                    className={`savio-finder-row ${server?.id === c.id ? "is-active" : ""}`}
                    title={`${c.protocol.toUpperCase()} · ${c.host}${c.share ? `/${c.share}` : ""}`}
                  >
                    <Server size={15} aria-hidden />
                    <span className="min-w-0 flex-1 truncate text-start">{c.name}</span>
                    <span className="text-[0.625rem] uppercase opacity-70">{c.protocol}</span>
                  </button>
                </li>
              ))}
            </ul>
            <button type="button" onClick={() => navigate("/shared-folders")} className="savio-finder-row mt-1 text-[var(--color-muted)]">
              <Plus size={15} aria-hidden />
              <span>{x.addNas}</span>
            </button>
          </section>
          <div className="mt-auto space-y-2 px-1 pb-1">
            {user && <p className="truncate text-[0.6875rem] text-[var(--color-muted)]">{x.signed(user)}</p>}
            {lockEnabled && (
              <button type="button" onClick={() => setShowDsm(true)} className="savio-finder-row">
                <Settings size={15} aria-hidden />
                <span>{x.dsm}</span>
              </button>
            )}
            {lockEnabled && (
              <button type="button" onClick={() => void lock()} className="savio-finder-row">
                <Lock size={15} aria-hidden />
                <span>{x.lock}</span>
              </button>
            )}
            <SavioSignature />
          </div>
        </aside>

        {/* Main */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Toolbar */}
          <div className="savio-finder-toolbar flex flex-wrap items-center gap-2 px-3 py-2.5">
            <div className="flex">
              <button
                type="button"
                className="savio-tool"
                disabled={pos <= 0}
                onClick={() => { setPos((p) => p - 1); setSelected(null); }}
                aria-label={x.back}
                title={x.back}
              >
                <ChevronLeft size={18} />
              </button>
              <button
                type="button"
                className="savio-tool"
                disabled={pos >= history.length - 1}
                onClick={() => { setPos((p) => p + 1); setSelected(null); }}
                aria-label={x.forward}
                title={x.forward}
              >
                <ChevronRight size={18} />
              </button>
            </div>
            <h1 className="min-w-0 flex-1 truncate text-sm font-bold">
              {crumbs.length ? crumbs[crumbs.length - 1].label : x.title}
            </h1>
            {/* Volumes on a phone, where the sidebar is hidden. */}
            <select
              className="savio-field sm:hidden"
              value={volume?.path ?? ""}
              onChange={(e) => e.target.value && open(e.target.value)}
              aria-label={x.volumes}
            >
              {volumes?.map((v) => (
                <option key={v.path} value={v.path}>
                  {v.label}
                </option>
              ))}
            </select>
            <div className="savio-segment flex">
              <button type="button" className={`savio-tool ${view === "list" ? "is-on" : ""}`} onClick={() => setViewSaved("list")} aria-label="List">
                <List size={16} />
              </button>
              <button type="button" className={`savio-tool ${view === "icons" ? "is-on" : ""}`} onClick={() => setViewSaved("icons")} aria-label="Icons">
                <LayoutGrid size={16} />
              </button>
            </div>
            <button
              type="button"
              className={`savio-tool ${showHidden ? "is-on" : ""}`}
              onClick={() => setShowHidden((v) => !v)}
              title={x.hidden}
              aria-label={x.hidden}
            >
              {showHidden ? <Eye size={16} /> : <EyeOff size={16} />}
            </button>
            {current && (
              <button
                type="button"
                className={`savio-tool ${favs.includes(current) ? "is-on" : ""}`}
                onClick={() => toggleFav(current)}
                title={favs.includes(current) ? x.removeFav : x.addFav}
                aria-label={favs.includes(current) ? x.removeFav : x.addFav}
              >
                {favs.includes(current) ? <StarOff size={16} /> : <Star size={16} />}
              </button>
            )}
            <button type="button" className="savio-tool" onClick={load} title={x.refresh} aria-label={x.refresh}>
              <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
            </button>
            <label className="savio-search flex items-center gap-1.5">
              <Search size={14} aria-hidden />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={x.search} aria-label={x.search} />
            </label>
          </div>

          {/* Path bar */}
          <nav className="savio-pathbar flex items-center gap-1 overflow-x-auto px-3 py-1.5 text-xs" aria-label="Path">
            {crumbs.map((c, i) => (
              <span key={c.path} className="flex shrink-0 items-center gap-1">
                {i > 0 && <ChevronRight size={12} className="text-[var(--color-muted)]" aria-hidden />}
                <button type="button" onClick={() => open(c.path)} className="savio-crumb">
                  {i === 0 ? (remote ? <Server size={12} aria-hidden /> : <HardDrive size={12} aria-hidden />) : <Folder size={12} aria-hidden />}
                  {c.label}
                </button>
              </span>
            ))}
          </nav>

          <div className="flex min-h-0 flex-1">
            {/* Files */}
            <div className="min-w-0 flex-1 overflow-auto">
              {error && <p className="m-4 text-sm text-[var(--color-bad)]">{error}</p>}
              {!error && !loading && shown.length === 0 && current && (
                <div className="flex h-full flex-col items-center justify-center gap-2 p-10 text-sm text-[var(--color-muted)]">
                  <FolderOpen size={40} aria-hidden />
                  {x.empty}
                </div>
              )}
              {view === "list" ? (
                <table className="savio-finder-table w-full text-sm">
                  <thead>
                    <tr>
                      <th onClick={() => sortBy("name")}>{x.name}</th>
                      <th className="hidden lg:table-cell" onClick={() => sortBy("date")}>{x.date}</th>
                      <th className="text-end" onClick={() => sortBy("size")}>{x.size}</th>
                      <th className="hidden 2xl:table-cell">{x.kind}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((e) => (
                      <tr
                        key={e.path}
                        className={selected?.path === e.path ? "is-selected" : ""}
                        onClick={() => setSelected(e)}
                        onDoubleClick={() => (e.is_dir ? open(e.path) : void sendToPs5(e))}
                      >
                        <td>
                          <span className="flex min-w-0 items-center gap-2">
                            <EntryIcon e={e} size={17} />
                            <span className="truncate">{e.name}</span>
                          </span>
                        </td>
                        <td className="hidden whitespace-nowrap text-[var(--color-muted)] lg:table-cell">{fmtDate(e.mtime)}</td>
                        <td className="whitespace-nowrap text-end tabular-nums text-[var(--color-muted)]">{e.is_dir ? "—" : formatBytes(e.size)}</td>
                        <td className="hidden text-[var(--color-muted)] 2xl:table-cell">{kindOf(e, x)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className="grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-2 p-3">
                  {shown.map((e) => (
                    <button
                      key={e.path}
                      type="button"
                      className={`savio-icon-cell ${selected?.path === e.path ? "is-selected" : ""}`}
                      onClick={() => setSelected(e)}
                      onDoubleClick={() => (e.is_dir ? open(e.path) : void sendToPs5(e))}
                      title={e.name}
                    >
                      <EntryIcon e={e} size={44} />
                      <span className="line-clamp-2 break-all text-center text-xs">{e.name}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Info pane */}
            <aside className="savio-finder-info hidden w-64 shrink-0 flex-col items-center gap-3 overflow-y-auto p-4 text-center lg:flex">
              {selected ? (
                <>
                  <div className="savio-info-icon flex h-24 w-24 items-center justify-center rounded-3xl">
                    <EntryIcon e={selected} size={52} />
                  </div>
                  <div className="w-full break-all text-sm font-bold">{selected.name}</div>
                  <dl className="w-full space-y-1 text-start text-xs">
                    <div className="flex justify-between gap-2">
                      <dt className="text-[var(--color-muted)]">{x.kind}</dt>
                      <dd>{kindOf(selected, x)}</dd>
                    </div>
                    {!selected.is_dir && (
                      <div className="flex justify-between gap-2">
                        <dt className="text-[var(--color-muted)]">{x.size}</dt>
                        <dd className="tabular-nums">{formatBytes(selected.size)}</dd>
                      </div>
                    )}
                    <div className="flex justify-between gap-2">
                      <dt className="text-[var(--color-muted)]">{x.date}</dt>
                      <dd>{fmtDate(selected.mtime)}</dd>
                    </div>
                  </dl>
                  <button
                    type="button"
                    disabled={opening}
                    onClick={() => void sendToPs5(selected)}
                    className="savio-amber-button mt-2 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-[10px] text-sm font-bold disabled:opacity-60"
                  >
                    <Send size={15} aria-hidden /> {opening ? x.sending : x.send}
                  </button>
                </>
              ) : (
                <p className="mt-10 text-xs text-[var(--color-muted)]">{x.pick}</p>
              )}
            </aside>
          </div>

          {/* Status bar */}
          <div className="savio-finder-status flex items-center justify-between gap-2 px-3 py-1.5 text-[0.6875rem] text-[var(--color-muted)]">
            <span>
              {x.items(shown.length)}
              {volume ? ` · ${x.free(formatBytes(volume.free_bytes))}` : ""}
            </span>
            {selected && (
              <button
                type="button"
                disabled={opening}
                onClick={() => void sendToPs5(selected)}
                className="savio-amber-button inline-flex min-h-7 items-center gap-1.5 rounded-[8px] px-3 text-xs font-bold lg:hidden"
              >
                <Send size={12} aria-hidden /> {x.send}
              </button>
            )}
          </div>
        </div>
      </div>
      {showDsm && <DsmSettingsDialog x={x} onClose={() => setShowDsm(false)} />}
    </div>
  );
}
