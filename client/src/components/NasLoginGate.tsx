// PS5Upload Fork by Savio: "PS5Upload Fork wants to access the NAS" — the administrator sign-in
// sheet, like macOS asks for an administrator's password. Created by Savio™.

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { HardDrive, KeyRound, Lock, ShieldCheck } from "lucide-react";

import { nasLogin, useNasLock, installNasLockWatcher } from "../lib/nasAccess";
import { useLangStore } from "../state/lang";
import { APP_FULL_NAME } from "../brand";
import { SavioSignature } from "./SavioSignature";

const TEXT = {
  it: {
    title: `${APP_FULL_NAME} vuole accedere al NAS`,
    body: "Per sfogliare i volumi e le cartelle del NAS e inviare giochi alla PS5, inserisci nome utente e password di un amministratore di DSM.",
    user: "Nome utente",
    pass: "Password",
    otp: "Codice di verifica (2 passaggi)",
    unlock: "Sblocca",
    checking: "Verifica in corso…",
    note: "La password viene controllata da DSM sul NAS e non viene salvata. L'accesso resta valido 12 ore su questo browser.",
  },
  en: {
    title: `${APP_FULL_NAME} wants to access the NAS`,
    body: "To browse the NAS's volumes and folders and send games to the PS5, enter the user name and password of a DSM administrator.",
    user: "User name",
    pass: "Password",
    otp: "Verification code (2-step)",
    unlock: "Unlock",
    checking: "Checking…",
    note: "DSM on the NAS checks the password; it is never stored. The access lasts 12 hours in this browser.",
  },
} as const;

export function NasLoginSheet({ onUnlocked }: { onUnlocked?: () => void }) {
  const lang = useLangStore((s) => s.lang);
  const x = lang === "it" ? TEXT.it : TEXT.en;
  const [user, setUser] = useState("");
  const [pass, setPass] = useState("");
  const [otp, setOtp] = useState("");
  const [needOtp, setNeedOtp] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shake, setShake] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const a = await nasLogin(user.trim(), pass, needOtp ? otp : undefined);
    setBusy(false);
    if (a.ok) {
      setPass("");
      onUnlocked?.();
      return;
    }
    if (a.otp_required) setNeedOtp(true);
    setError(a.error ?? "Accesso negato");
    setShake(true);
    window.setTimeout(() => setShake(false), 450);
  };

  return (
    <form
      onSubmit={submit}
      className={`savio-panel savio-login w-full max-w-md p-7 ${shake ? "savio-shake" : ""}`}
      data-testid="nas-login"
    >
      <div className="flex items-start gap-4">
        <div className="savio-lock-badge relative flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl">
          <HardDrive size={28} aria-hidden />
          <span className="savio-lock-mini absolute -bottom-1 -end-1 flex h-6 w-6 items-center justify-center rounded-full">
            <Lock size={13} aria-hidden />
          </span>
        </div>
        <div className="min-w-0">
          <h1 className="text-lg font-bold leading-snug">{x.title}</h1>
          <p className="mt-1.5 text-sm leading-relaxed text-[var(--color-muted)]">{x.body}</p>
        </div>
      </div>

      <div className="mt-6 space-y-3">
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-[var(--color-muted)]">{x.user}</span>
          <input
            className="savio-field w-full"
            autoComplete="username"
            autoFocus
            value={user}
            onChange={(e) => setUser(e.target.value)}
            required
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-[var(--color-muted)]">{x.pass}</span>
          <input
            className="savio-field w-full"
            type="password"
            autoComplete="current-password"
            value={pass}
            onChange={(e) => setPass(e.target.value)}
            required
          />
        </label>
        {needOtp && (
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[var(--color-muted)]">{x.otp}</span>
            <input
              className="savio-field w-full tracking-[0.3em]"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={otp}
              onChange={(e) => setOtp(e.target.value)}
              autoFocus
            />
          </label>
        )}
      </div>

      {error && (
        <p role="alert" className="mt-4 flex items-start gap-2 text-sm text-[var(--color-bad)]">
          <span className="savio-led savio-led-red mt-1.5 shrink-0" aria-hidden /> {error}
        </p>
      )}

      <div className="mt-6 flex items-center justify-between gap-3">
        <SavioSignature />
        <button
          type="submit"
          disabled={busy}
          className="savio-amber-button inline-flex min-h-10 items-center gap-2 rounded-[10px] px-5 text-sm font-bold disabled:opacity-60"
        >
          <KeyRound size={15} aria-hidden />
          {busy ? x.checking : x.unlock}
        </button>
      </div>
      <p className="mt-5 flex items-start gap-1.5 text-[0.6875rem] leading-relaxed text-[var(--color-muted)]">
        <ShieldCheck size={12} className="mt-0.5 shrink-0" aria-hidden /> {x.note}
      </p>
    </form>
  );
}

/** Wraps the whole app: while the engine is locked, only the sign-in sheet shows. */
export function NasLoginGate({ children }: { children: ReactNode }) {
  const { status, locked, refresh } = useNasLock();

  useEffect(() => {
    installNasLockWatcher();
    void refresh();
  }, [refresh]);

  if (!status) {
    // The first answer usually takes a few ms: keep the window dark, not empty-white.
    return <div className="min-h-screen bg-[#0f1217]" />;
  }
  if (locked) {
    return (
      <div className="savio-lock-screen flex min-h-screen items-center justify-center p-5">
        {/* A fresh page after unlocking: everything that ran locked starts again with the session. */}
        <NasLoginSheet onUnlocked={() => window.location.reload()} />
      </div>
    );
  }
  return <>{children}</>;
}
