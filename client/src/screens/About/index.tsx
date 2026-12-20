import { useEffect, useState } from "react";
import {
  Heart,
  Globe,
  Mail,
  Sparkles,
  ShieldAlert,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { openExternalUrl as openExternal } from "../../lib/openExternalUrl";
import { getAppVersion } from "../../lib/appVersion";
import { FEATURES } from "./features";

import { useNavigate } from "react-router";

import { useTr } from "../../state/lang";
import { Button, Card, Badge } from "../../components";
import { RoomNoticeText, useRoomNoticeTitle } from "../../components/RoomNoticeText";

import { APP_NAME, AUTHOR_EMAIL, AUTHOR_NAME, LICENSE_URL, PAYPAL_URL, REPO_ISSUES_URL, REPO_URL, UPSTREAM_NOTICE, UPSTREAM_URL } from "../../brand";
import { DonateButton, SavioSignature } from "../../components/SavioSignature";

const AUTHOR_SITE = "github.com/SavioAthos";

const URLS = {
  website: REPO_URL,
  authorSite: "https://github.com/SavioAthos",
  github: REPO_URL,
  issues: REPO_ISSUES_URL,
  license: LICENSE_URL,
  changelog: `${REPO_URL}/blob/main/CHANGELOG.md`,
  disclaimer: `${REPO_URL}/blob/main/DISCLAIMER.md`,
  credits: `${REPO_URL}#crediti`,
  author: "https://github.com/SavioAthos",
  upstream: UPSTREAM_URL,
  coffee: PAYPAL_URL,
  email: `mailto:${AUTHOR_EMAIL}`,
};

/** `embedded`: shown as the About tab of Help, under that screen's own header. */
export default function AboutScreen({ embedded = false }: { embedded?: boolean } = {}) {
  const tr = useTr();
  const noticeTitle = useRoomNoticeTitle();
  const navigate = useNavigate();
  const [version, setVersion] = useState<string>("");

  useEffect(() => {
    getAppVersion()
      .then(setVersion)
      .catch(() => setVersion(""));
  }, []);

  return (
    <div className={embedded ? "" : "app-page"}>
      {/* Hero — large logo, big type, version pill, one-line pitch,
          three primary links. All centered on narrow screens; the
          desktop two-column treatment lives below. */}
      <header className="flex flex-col items-center pt-4 pb-10 text-center">
        <img
          src={`${import.meta.env.BASE_URL.replace(/\/+$/, "")}/logo-square.png`}
          alt=""
          aria-hidden
          className="mb-5 h-24 w-24 rounded-2xl shadow-[var(--shadow-logo)]"
        />
        <h1 className="savio-title text-4xl font-bold tracking-tight">{APP_NAME}</h1>
        <div className="mt-2"><SavioSignature /></div>
        <div className="mt-2 flex items-center gap-2">
          {version && (
            <Badge tone="neutral" variant="outline" size="md" className="font-mono">
              v{version}
            </Badge>
          )}
          <Badge tone="good" variant="soft" size="md">GPL-3</Badge>
        </div>
        <p className="mt-5 max-w-xl text-base leading-relaxed text-[var(--color-muted)]">
          {tr(
            "about_tagline",
            undefined,
            "Fast, reliable uploads from your computer to your PS5. Transfer, mount, and browse — designed to live alongside your PS5-side tools.",
          )}
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          <PrimaryLink
            icon={<Globe size={14} />}
            label={tr("about_website", undefined, "Website")}
            onClick={() => openExternal(URLS.website)}
          />
          <PrimaryLink
            icon={<GithubIcon />}
            label="GitHub"
            // The source of exactly this version (the AGPL parts' source offer, too).
            onClick={() => openExternal(URLS.github)}
          />
          <DonateButton />
        </div>
        <button
          type="button"
          onClick={() => navigate("/thanks")}
          className="mt-3 text-xs text-[var(--color-muted)] underline-offset-2 hover:text-[var(--color-text)] hover:underline"
          data-testid="about-thanks"
        >
          {tr("about_thanks_link", undefined, "Thank you to everyone who supports PS5Upload →")}
        </button>
      </header>

      {/* Features — 2-wide grid on sm+, 3-wide on lg+. Compact icon
          cards so the page doesn't turn into a wall of words. */}
      <section className="mb-10">
        <SectionTitle icon={Sparkles}>
          {tr("about_what_it_does", undefined, "What it does")}
        </SectionTitle>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <FeatureTile
              key={f.titleKey}
              icon={f.icon}
              title={tr(f.titleKey, undefined, f.titleFallback)}
              body={tr(f.bodyKey, undefined, f.bodyFallback)}
            />
          ))}
        </div>
      </section>

      {/* Author — single row, modest weight. */}
      <section className="mb-8">
        <SectionTitle>{tr("about_credits", undefined, "Credits")}</SectionTitle>
        <Card>
          <div className="flex flex-col gap-3 text-sm md:flex-row md:items-center md:justify-between">
            <div>
              <div className="text-xs uppercase tracking-wider text-[var(--color-muted)]">
                {tr("created_by", undefined, "Created by")}
              </div>
              <button
                type="button"
                onClick={() => openExternal(URLS.authorSite)}
                className="mt-0.5 text-base font-medium hover:text-[var(--color-accent)] max-md:inline-flex max-md:min-h-11 max-md:items-center"
              >
                {AUTHOR_NAME}
              </button>
              <button
                type="button"
                onClick={() => openExternal(URLS.authorSite)}
                className="ms-2 text-xs text-[var(--color-muted)] hover:text-[var(--color-accent)] max-md:inline-flex max-md:min-h-11 max-md:items-center"
              >
                {AUTHOR_SITE}
              </button>
              <p className="mt-2 max-w-lg text-xs leading-relaxed text-[var(--color-muted)]">
                {tr(
                  "about_credits_text",
                  undefined,
                  "See LICENSE and the project README for credits to the upstream projects ps5upload builds on.",
                )}
              </p>
              <button
                type="button"
                onClick={() => openExternal(URLS.upstream)}
                className="mt-2 block max-w-lg text-start text-[0.6875rem] leading-relaxed text-[var(--color-muted)] hover:text-[var(--color-text)]"
              >
                {UPSTREAM_NOTICE}
              </button>
              <p className="mt-2 max-w-lg text-xs leading-relaxed text-[var(--color-muted)]">
                {tr(
                  "about_support_scene",
                  undefined,
                  "ps5upload is one tool among many. The PS5 scene is full of great work: loaders, kernel patches, mount tools, dumpers, cheat engines, file managers and more. If something here saves you time, the people behind those tools deserve the same thanks. Please support them too.",
                )}
              </p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Mail size={12} />}
              onClick={() => openExternal(URLS.email)}
              className="shrink-0"
            >
              {AUTHOR_EMAIL}
            </Button>
          </div>
        </Card>
      </section>

      {/* Research-purpose notice. This tool drives a jailbroken console;
          the risks are real and the user carries them, so state that
          plainly in the app rather than only in the repo. Full terms
          live in DISCLAIMER.md. */}
      <section className="mb-8">
        <SectionTitle icon={ShieldAlert}>
          {tr("about_disclaimer_title", undefined, "Disclaimer")}
        </SectionTitle>
        <Card className="p-4">
          <p className="text-sm leading-relaxed text-[var(--color-muted)]">
            {tr(
              "about_disclaimer_purpose",
              undefined,
              "ps5upload is provided for research, educational, interoperability, and homebrew development purposes only. It is not affiliated with, endorsed by, or connected to Sony Interactive Entertainment Inc. \u201cPlayStation\u201d and \u201cPS5\u201d are trademarks of Sony Interactive Entertainment Inc., used here for identification only.",
            )}
          </p>
          <p className="mt-3 text-sm leading-relaxed text-[var(--color-muted)]">
            {tr(
              "about_disclaimer_risk",
              undefined,
              "This software is provided \u201cas is\u201d, without warranty of any kind. Operating a modified console can permanently damage it, irreversibly destroy saves and licences, and get your account or console banned. You use it entirely at your own risk and accept full responsibility for the consequences. Back up anything you cannot afford to lose before you begin.",
            )}
          </p>
          <p className="mt-3 text-sm leading-relaxed text-[var(--color-muted)]">
            {tr(
              "about_disclaimer_piracy",
              undefined,
              "Use it only with hardware you own and content you lawfully own. It must not be used to copy, distribute, or run software you do not have the right to use.",
            )}
          </p>
          {/* Play Rooms (13.0.0): the responsibility notice in full, always reachable here. */}
          <p className="mt-3 text-sm leading-relaxed text-[var(--color-muted)]" data-testid="about-disclaimer-rooms">
            {tr(
              "about_disclaimer_rooms",
              undefined,
              "Play Rooms, chat and voice: PS5Upload only gives you the tool. Nobody behind it runs, watches, records, stores or moderates rooms, chat, voice, names or room names, and it isn't responsible for what users say, share or do. You're responsible for your own conduct and for following the law and the rules of the platforms and games you use. Parents and guardians are responsible for supervising children. You can mute, hide, remove or block anyone.",
            )}
          </p>
          <div className="mt-3 rounded-lg bg-[var(--color-surface)] p-3" data-testid="about-room-notice">
            <p className="mb-1 text-sm font-medium">{noticeTitle}</p>
            <RoomNoticeText className="space-y-1.5 text-xs leading-relaxed text-[var(--color-muted)]" />
          </div>
          {/* 13.0.0 legal audit: liability, your responsibility, privacy, experimental features,
              donations, licenses and contact, the same words as DISCLAIMER.md in short. */}
          <div className="mt-3 space-y-3 text-sm leading-relaxed text-[var(--color-muted)]" data-testid="about-disclaimer-more">
            <p>
              {tr(
                "about_disclaimer_liability",
                undefined,
                "The people who make PS5Upload aren't liable for lost or damaged data, damage to a console or any other device, a banned or restricted account or console, or any other action a platform takes against you.",
              )}
            </p>
            <p>
              {tr(
                "about_disclaimer_responsibility",
                undefined,
                "You're responsible for what you install, copy, share, stream and send with PS5Upload. Use only games, saves and other content you own or have the right to use, and follow the laws where you live and the terms of the platforms you use. PS5Upload manages your own games and backups: it doesn't provide games, and it won't help anyone get games they don't own.",
              )}
            </p>
            <p data-testid="about-privacy">
              {tr(
                "about_disclaimer_privacy",
                undefined,
                "Privacy: PS5Upload has no accounts and sends no usage data. Your games, files, settings and logs stay on your own devices and PS5s, and a bug report goes only where you post it. To connect people over the internet, the Play Rooms hub sees your network address and what a listed room shows; it keeps them in memory only while they're needed, logs no addresses or names, and never carries chat, voice or video. Services you choose to use (GitHub, Tailscale, artwork and cheat sources, streaming sites, Ko-fi) follow their own privacy terms.",
              )}
            </p>
            <p>
              {tr(
                "about_disclaimer_experimental",
                undefined,
                "Features marked Experimental, such as the PS5's USB Ethernet adapter, are barely tested and may not work. Use them at your own risk.",
              )}
            </p>
            <p>
              {tr(
                "about_disclaimer_donations",
                undefined,
                "Support is voluntary. A donation is a gift: it buys nothing, unlocks nothing, creates no obligation and isn't refundable.",
              )}
            </p>
            <p>
              {tr(
                "about_disclaimer_licenses",
                undefined,
                "PS5Upload is free software under the GPL v3. It includes other people's open-source work under their own licenses. The credits, the license texts and every release's full source code are on GitHub.",
              )}
            </p>
            <p data-testid="about-contact">
              {tr(
                "about_disclaimer_contact",
                { email: AUTHOR_EMAIL },
                `Legal questions, copyright or takedown requests: email ${AUTHOR_EMAIL} or open an issue on GitHub.`,
              )}
            </p>
            <p className="text-xs">
              {tr(
                "about_disclaimer_summary",
                undefined,
                "This is a plain-language summary, not legal advice. The full terms decide.",
              )}
            </p>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<ShieldAlert size={12} />}
              onClick={() => openExternal(URLS.disclaimer)}
            >
              {tr("about_disclaimer_read_full", undefined, "Read the full terms")}
            </Button>
            <Button variant="secondary" size="sm" onClick={() => openExternal(URLS.credits)}>
              {tr("about_licenses_link", undefined, "Licenses & credits")}
            </Button>
          </div>
        </Card>
      </section>

      {/* Footer links + made-with */}
      <footer className="flex flex-col items-center gap-3 pb-4 text-xs text-[var(--color-muted)]">
        <div className="flex flex-wrap items-center justify-center gap-4">
          <FooterLink
            label={tr("report_issue", undefined, "Report an issue")}
            onClick={() => openExternal(URLS.issues)}
          />
          <span className="opacity-30">·</span>
          <FooterLink
            label={tr("license", undefined, "License")}
            onClick={() => openExternal(URLS.license)}
          />
          <span className="opacity-30">·</span>
          <FooterLink
            label={tr("changelog", undefined, "Changelog on GitHub")}
            onClick={() => openExternal(URLS.changelog)}
          />
        </div>
        <p className="opacity-60">
          {tr("about_made_with", "Made with")}{" "}
          <Heart
            size={10}
            className="mx-0.5 inline -translate-y-[1px] text-[var(--color-bad)]"
          />{" "}
          {tr("about_for_the_ps5_scene", "for the PS5 scene.")}
        </p>
      </footer>
    </div>
  );
}

function SectionTitle({
  icon: Icon,
  children,
}: {
  icon?: typeof Sparkles;
  children: React.ReactNode;
}) {
  return (
    <h2 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[var(--color-muted)]">
      {Icon && <Icon size={13} />}
      <span>{children}</span>
    </h2>
  );
}

function FeatureTile({
  icon: Icon,
  title,
  body,
}: {
  icon: LucideIcon;
  title: string;
  body: string;
}) {
  return (
    <div className="surface-panel flex flex-col gap-2 p-5">
      <Icon size={18} className="text-[var(--color-accent)]" />
      <div className="text-sm font-semibold">{title}</div>
      <div className="text-xs leading-relaxed text-[var(--color-muted)]">
        {body}
      </div>
    </div>
  );
}

/** Hero links are the shared Button primitive (md so they read as
 *  CTAs); `accent` maps to the primary variant for the coffee link. */
function PrimaryLink({
  icon,
  label,
  accent,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  accent?: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      variant={accent ? "primary" : "secondary"}
      size="md"
      leftIcon={icon}
      onClick={onClick}
    >
      {label}
    </Button>
  );
}

function FooterLink({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="hover:text-[var(--color-text)] hover:underline max-md:inline-flex max-md:min-h-11 max-md:items-center"
    >
      {label}
    </button>
  );
}

/** Lucide doesn't ship an X-the-social-network icon; this is an
 *  inline SVG at Lucide's stroke-width so it fits visually. */


// lucide-react v1 removed brand icons (Github, etc.), so we inline the
// mark — same pattern as XIcon above.
function GithubIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={14}
      height={14}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden
    >
      <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23A11.509 11.509 0 0 1 12 5.803c1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222 0 1.606-.014 2.898-.014 3.293 0 .322.216.694.825.576C20.565 22.092 24 17.595 24 12.297c0-6.627-5.373-12-12-12" />
    </svg>
  );
}
