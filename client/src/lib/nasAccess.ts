// PS5Upload Fork by Savio: the NAS sign-in and volumes (engine: nas_access.rs). Created by Savio™.

import { create } from "zustand";

import { getEngineUrl } from "../state/engine";
import { remoteApi } from "../api/remote";
import { isRemotePath, parseRemotePath, remotePath } from "./remotePath";

export interface NasStatus {
  /** The engine asks for a DSM administrator before the API opens. */
  enabled: boolean;
  /** This browser has a valid session (or the lock is off). */
  unlocked: boolean;
  user: string | null;
  /** The NAS is mounted in the container (the Synology package). */
  nas: boolean;
}

export interface NasVolume {
  name: string;
  label: string;
  path: string;
  kind: "volume" | "usb" | "esata";
  free_bytes: number | null;
}

export interface NasEntry {
  name: string;
  path: string;
  is_dir: boolean;
  size: number;
  mtime: number;
}

export interface LoginAnswer {
  ok: boolean;
  user?: string;
  error?: string;
  otp_required?: boolean;
}

function url(path: string): string {
  return `${getEngineUrl()}${path}`;
}

async function readError(r: Response): Promise<string> {
  try {
    const j = (await r.json()) as { error?: string; message?: string };
    return j.message || j.error || `HTTP ${r.status}`;
  } catch {
    return `HTTP ${r.status}`;
  }
}

export async function fetchNasStatus(): Promise<NasStatus> {
  try {
    const r = await fetch(url("/api/nas/status"), { credentials: "include" });
    if (!r.ok) return { enabled: false, unlocked: true, user: null, nas: false };
    return (await r.json()) as NasStatus;
  } catch {
    // An engine without this route (desktop app, older image): nothing to unlock.
    return { enabled: false, unlocked: true, user: null, nas: false };
  }
}

export async function nasLogin(username: string, password: string, otp?: string): Promise<LoginAnswer> {
  try {
    const r = await fetch(url("/api/nas/login"), {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username, password, otp_code: otp || null }),
    });
    return (await r.json()) as LoginAnswer;
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}

export async function nasLogout(): Promise<void> {
  try {
    await fetch(url("/api/nas/logout"), { method: "POST", credentials: "include" });
  } catch {
    // signed out locally anyway
  }
}

export async function fetchVolumes(): Promise<NasVolume[]> {
  const r = await fetch(url("/api/nas/volumes"), { credentials: "include" });
  if (r.status === 401) signalLocked();
  if (!r.ok) throw new Error(await readError(r));
  return (await r.json()) as NasVolume[];
}

// ─── DSM address (administrators only: the API is locked until sign-in) ───────

export interface DsmConfig {
  host: string;
  port: number | null;
  https: boolean;
}

export interface DsmSettings {
  app: DsmConfig | null;
  install: DsmConfig | null;
  detected: { http: number | null; https: number | null };
  candidates: { url: string; from: "app" | "install" | "env" | "dsm" | "default" }[];
}

export async function fetchDsmSettings(): Promise<DsmSettings> {
  const r = await fetch(url("/api/nas/dsm"), { credentials: "include" });
  if (r.status === 401) signalLocked();
  if (!r.ok) throw new Error(await readError(r));
  return (await r.json()) as DsmSettings;
}

export async function saveDsmSettings(
  body: { host: string; port: number | null; https: boolean } | { reset: true },
): Promise<{ ok: boolean; url?: string; error?: string }> {
  const r = await fetch(url("/api/nas/dsm"), {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (r.status === 401) signalLocked();
  try {
    return (await r.json()) as { ok: boolean; url?: string; error?: string };
  } catch {
    return { ok: false, error: `HTTP ${r.status}` };
  }
}

export async function listFolder(path: string): Promise<NasEntry[]> {
  if (isRemotePath(path)) return listRemoteFolder(path);
  const r = await fetch(url(`/api/local/list-dir?path=${encodeURIComponent(path)}`), { credentials: "include" });
  if (r.status === 401) signalLocked();
  if (!r.ok) throw new Error(await readError(r));
  return (await r.json()) as NasEntry[];
}

// ─── Lock state shared by the gate and the Finder ─────────────────────────────

interface NasLockState {
  status: NasStatus | null;
  /** Set when an API call came back "sign in first" (the session expired). */
  locked: boolean;
  refresh: () => Promise<void>;
  setLocked: (v: boolean) => void;
}

export const useNasLock = create<NasLockState>((set) => ({
  status: null,
  locked: false,
  refresh: async () => {
    const status = await fetchNasStatus();
    set({ status, locked: status.enabled && !status.unlocked });
  },
  setLocked: (locked) => set({ locked }),
}));

/** A request came back "sign in first". One refused request is not proof the session ended (a
 *  request sent without the cookie, a race with the sign-in): ask the engine before locking. */
let checking: Promise<void> | null = null;
function signalLocked() {
  if (checking) return;
  checking = fetchNasStatus()
    .then((s) => {
      if (s.enabled && !s.unlocked) useNasLock.getState().setLocked(true);
    })
    .finally(() => {
      checking = null;
    });
}

/** Watches every engine call: a 401 "nas_login_required" brings the sign-in sheet back. */
export function installNasLockWatcher(): void {
  if (typeof window === "undefined" || (window as unknown as { __nasWatch?: boolean }).__nasWatch) return;
  (window as unknown as { __nasWatch?: boolean }).__nasWatch = true;
  const original = window.fetch.bind(window);
  window.fetch = async (...args: Parameters<typeof fetch>) => {
    const r = await original(...args);
    if (r.status === 401) {
      const target = typeof args[0] === "string" ? args[0] : args[0] instanceof URL ? args[0].href : args[0].url;
      if (target.includes("/api/") && !target.includes("/api/nas/")) {
        r.clone()
          .json()
          .then((j: { error?: string }) => {
            if (j?.error === "nas_login_required") signalLocked();
          })
          .catch(() => undefined);
      }
    }
    return r;
  };
}

export function formatBytes(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  let v = n;
  let i = 0;
  while (v >= 1000 && i < units.length - 1) {
    v /= 1000;
    i++;
  }
  return `${v >= 100 || i === 0 ? Math.round(v) : v.toFixed(1)} ${units[i]}`;
}

/** A folder on another NAS (a saved SMB, SFTP, FTP, WebDAV or NFS server), every page of it. */
async function listRemoteFolder(path: string): Promise<NasEntry[]> {
  const parsed = parseRemotePath(path);
  if (!parsed) return [];
  const out: NasEntry[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 50; page++) {
    const r = await remoteApi.listDir(path, cursor);
    for (const e of r.entries) {
      const inner = `${parsed.path.replace(/\/+$/, "")}/${e.name}`;
      out.push({
        name: e.name,
        path: remotePath(parsed.connectionId, inner),
        is_dir: e.is_dir,
        size: e.size,
        mtime: e.mtime ?? 0,
      });
    }
    if (!r.next_cursor) break;
    cursor = r.next_cursor;
  }
  return out;
}
