// "Created by Savio™": the signature used in every app by Savio Patruno (same as MacTweaks).

import { Heart, PenLine } from "lucide-react";

import { openExternalUrl } from "../lib/openExternalUrl";
import { PAYPAL_URL } from "../brand";

export function SavioSignature({ className = "" }: { className?: string }) {
  return (
    <span className={`savio-signature inline-flex items-center gap-1.5 ${className}`}>
      <PenLine size={13} strokeWidth={2.4} className="text-[var(--color-accent)]" aria-hidden />
      <span className="savio-signature-by">Created by</span>
      <span className="savio-signature-name">Savio™</span>
    </span>
  );
}

/** The blue PayPal capsule of MacTweaks ("Dona" / "Dona con PayPal"). */
export function DonateButton({ compact = false, className = "" }: { compact?: boolean; className?: string }) {
  return (
    <button
      type="button"
      onClick={() => void openExternalUrl(PAYPAL_URL)}
      title="Sostieni lo sviluppo con una donazione libera via PayPal"
      className={`savio-paypal inline-flex min-h-8 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-xs font-bold ${className}`}
    >
      <Heart size={12} fill="currentColor" aria-hidden />
      {compact ? "Dona" : "Dona con PayPal"}
    </button>
  );
}
