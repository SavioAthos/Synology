// Dona (/thanks): PS5Upload Fork by Savio is free; donations are voluntary, through PayPal.
// Created by Savio™.

import { Heart, Code, ShieldCheck } from "lucide-react";

import { openExternalUrl } from "../../lib/openExternalUrl";
import { useLangStore } from "../../state/lang";
import { APP_FULL_NAME, AUTHOR_NAME, PAYPAL_URL, REPO_URL } from "../../brand";
import { SavioSignature } from "../../components/SavioSignature";

const TEXT = {
  it: {
    title: "Sostieni lo sviluppo",
    intro: `${APP_FULL_NAME} è gratuito. Se ti è utile puoi offrire una donazione libera a ${AUTHOR_NAME} con PayPal.`,
    donate: "Dona con PayPal",
    repo: "Codice e aggiornamenti su GitHub",
    voluntary: "Le donazioni sono libere e volontarie e non danno diritto ad alcun servizio.",
  },
  en: {
    title: "Support development",
    intro: `${APP_FULL_NAME} is free. If you find it useful you can make a voluntary donation to ${AUTHOR_NAME} with PayPal.`,
    donate: "Donate with PayPal",
    repo: "Source code and updates on GitHub",
    voluntary: "Donations are voluntary and do not entitle you to any service.",
  },
} as const;

export default function ThanksScreen() {
  const lang = useLangStore((s) => s.lang);
  const x = lang === "it" ? TEXT.it : TEXT.en;
  return (
    <div className="app-page">
      <div className="savio-panel mx-auto mt-6 max-w-xl p-8 text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--color-accent-soft)]">
          <Heart size={28} className="text-[var(--color-accent)]" fill="currentColor" aria-hidden />
        </div>
        <h1 className="text-2xl font-bold tracking-tight">{x.title}</h1>
        <p className="mt-3 text-sm leading-relaxed text-[var(--color-muted)]">{x.intro}</p>
        <button
          type="button"
          onClick={() => void openExternalUrl(PAYPAL_URL)}
          className="savio-paypal mt-6 inline-flex min-h-11 items-center gap-2 rounded-full px-6 text-sm font-bold"
          data-testid="donate-paypal"
        >
          <Heart size={15} fill="currentColor" aria-hidden />
          {x.donate}
        </button>
        <div className="mt-3 text-xs text-[var(--color-muted)]">paypal.me/saviopatruno</div>
        <button
          type="button"
          onClick={() => void openExternalUrl(REPO_URL)}
          className="mt-6 inline-flex items-center gap-2 text-xs text-[var(--color-muted)] hover:text-[var(--color-text)]"
        >
          <Code size={14} aria-hidden /> {x.repo}
        </button>
        <p className="mt-6 flex items-center justify-center gap-1.5 text-[0.6875rem] text-[var(--color-muted)]">
          <ShieldCheck size={12} aria-hidden /> {x.voluntary}
        </p>
        <div className="mt-6 flex justify-center">
          <SavioSignature />
        </div>
      </div>
    </div>
  );
}
