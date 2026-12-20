import { useMemo } from "react";
import { ArrowLeft, Heart } from "lucide-react";
import { COFFEE_URL } from "../../lib/supportLinks";
import { t } from "../strings";
import { encodeQr, qrPath } from "../ui/qr";

/** Dona (console): the PayPal link of Savio Patruno as a code a phone can scan. Created by Savio™. */

/** The site's Thanks section: the other ways to support. */
export const THANKS_PAGE_URL = "https://github.com/SavioAthos/Synology";


function Qr({ text, label }: { text: string; label: string }) {
  const code = useMemo(() => {
    try {
      const q = encodeQr(text, "M");
      return { d: qrPath(q), n: q.size + 8 };
    } catch {
      return null;
    }
  }, [text]);
  if (!code) return null;
  return (
    <svg className="cw-thanks-qr" viewBox={`0 0 ${code.n} ${code.n}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect width={code.n} height={code.n} fill="#fff" />
      <path d={code.d} fill="#000" />
    </svg>
  );
}

export function Thanks({ onBack }: { onBack?: () => void }) {
  return (
    <div className="cw-settings cw-thanks" data-page="thanks">
      {onBack ? (
        <button type="button" className="cw-focusable cw-button cw-doc-back" data-action="back" onClick={onBack}>
          <ArrowLeft aria-hidden />
          <span>{t("cw_nav_settings")}</span>
        </button>
      ) : null}
      <h1 className="cw-h1">
        <Heart className="cw-thanks-heart" aria-hidden /> Dona · Donate
      </h1>
      <p>PS5Upload Fork by Savio è gratuito. Se ti è utile puoi sostenere Savio Patruno con una donazione libera via PayPal.</p>
      <section className="cw-home-section">
        <div className="cw-thanks-codes">
          <figure>
            <Qr text={COFFEE_URL} label="PayPal · paypal.me/saviopatruno" />
            <figcaption>PayPal · paypal.me/saviopatruno</figcaption>
          </figure>
          <figure>
            <Qr text={THANKS_PAGE_URL} label="GitHub · SavioAthos/Synology" />
            <figcaption>GitHub · SavioAthos/Synology</figcaption>
          </figure>
        </div>
        <p className="cw-dim cw-setting-note" data-thanks-voluntary="">
          Le donazioni sono libere e volontarie. Created by Savio™
        </p>
      </section>
    </div>
  );
}
