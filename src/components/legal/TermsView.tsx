import {ArrowLeft, Check, Copy, FileText, Lock, Mail, ShieldAlert} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import type {LegalSection} from '../../lib/routing';

interface TermsViewProps {
  initialSection?: LegalSection;
  onSectionChange?: (section: LegalSection) => void;
  onBack?: () => void;
}

const SUPPORT_EMAIL = 'aftloz-support@googlegroups.com';
const LAST_UPDATED = 'December 28, 2026';

const LEGAL_TABS: ReadonlyArray<{id: LegalSection; label: string}> = [
  {id: 'terms', label: 'Terms'},
  {id: 'privacy', label: 'Privacy'},
  {id: 'dmca', label: 'DMCA'},
];

function parseHashSection(): LegalSection | null {
  if (typeof window === 'undefined') return null;
  const hash = window.location.hash.replace(/^#/, '').toLowerCase();
  if (hash === 'terms' || hash === 'privacy' || hash === 'dmca') return hash;
  return null;
}

export function TermsView({
  initialSection = 'terms',
  onSectionChange,
  onBack,
}: TermsViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [activeTab, setActiveTab] = useState<LegalSection>(
    () => parseHashSection() ?? initialSection,
  );
  const [copiedEmail, setCopiedEmail] = useState(false);

  useEffect(() => {
    setActiveTab(parseHashSection() ?? initialSection);
  }, [initialSection]);

  useEffect(() => {
    const handleHashChange = () => {
      const fromHash = parseHashSection();
      if (fromHash) setActiveTab(fromHash);
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  // Always reset both window and app <main> scroll container to the very top on open or tab switch
  useEffect(() => {
    window.scrollTo({top: 0, behavior: 'instant' as ScrollBehavior});
    const scrollHost = containerRef.current?.closest('main');
    if (scrollHost) {
      scrollHost.scrollTop = 0;
    }
  }, [activeTab]);

  const handleSelectTab = (tab: LegalSection) => {
    setActiveTab(tab);
    if (typeof window !== 'undefined' && window.location.hash !== `#${tab}`) {
      window.history.replaceState(null, '', `#${tab}`);
    }
    onSectionChange?.(tab);
  };

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(SUPPORT_EMAIL);
      setCopiedEmail(true);
      window.setTimeout(() => setCopiedEmail(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div ref={containerRef} className="mx-auto max-w-3xl space-y-6 pb-8">
      <header className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-extrabold tracking-tight text-zinc-900 dark:text-white">
              Legal &amp; Policies
            </h1>
            <p className="mt-0.5 font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
              Last updated: {LAST_UPDATED}
            </p>
          </div>

          {onBack ? (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-zinc-200/80 px-3 text-xs font-semibold text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-white/[0.08] dark:text-zinc-300 dark:hover:bg-white/[0.06]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back to Home</span>
            </button>
          ) : null}
        </div>

        {/* Clean 3-tab underline bar: Terms · Privacy · DMCA */}
        <div
          role="tablist"
          aria-label="Legal sections"
          className="flex items-center gap-6 border-b border-zinc-200/80 dark:border-white/[0.07]"
        >
          {LEGAL_TABS.map((tab) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => handleSelectTab(tab.id)}
                className={`relative inline-flex min-h-[42px] items-center pb-2.5 pt-1 text-sm font-semibold transition-colors ${
                  selected
                    ? 'text-zinc-900 dark:text-white'
                    : 'text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200'
                }`}
              >
                <span>{tab.label}</span>
                {selected ? (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[var(--aftloz-accent)]"
                  />
                ) : null}
              </button>
            );
          })}
        </div>
      </header>

      {activeTab === 'terms' ? (
        <section aria-labelledby="terms-heading" className="space-y-5">
          <div className="flex items-center gap-2">
            <FileText className="aftloz-accent-text h-4 w-4 shrink-0" aria-hidden="true" />
            <h2
              id="terms-heading"
              className="font-display text-lg font-bold text-zinc-900 dark:text-white"
            >
              Terms of Service
            </h2>
          </div>

          <div className="divide-y divide-zinc-200/70 text-xs leading-relaxed text-zinc-600 dark:divide-white/[0.07] dark:text-zinc-300">
            <div id="conduct" className="scroll-mt-20 py-4 first:pt-0">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">
                <a href="#conduct" className="hover:text-[var(--aftloz-accent)]">
                  1. Community Conduct &amp; Upload Rights
                </a>
              </h3>
              <p className="mt-1.5">
                Only upload audio demos, stems, video clips, and artwork that you created or have
                explicit permission to share. By uploading, you grant Aftloz a limited, non-exclusive
                license solely to host, stream, display previews, and deliver your content to your
                selected trade partners while it remains on the platform. You retain ownership of your
                original work. Do not impersonate other producers or upload malware, spam, or
                harassing content.
              </p>
            </div>

            <div id="verify-vault" className="scroll-mt-20 py-4">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">
                <a href="#verify-vault" className="hover:text-[var(--aftloz-accent)]">
                  2. Fair Trading, Verify Vault &amp; Dispute Freeze
                </a>
              </h3>
              <p className="mt-1.5">
                Both members in a Verify Vault trade must upload genuine, full-length tracks
                matching the agreed sample. If either creator submits a fake-track report during
                verification, downloads remain frozen until the platform owner inspects the Vault
                evidence and resolves the dispute. Uploading corrupt, silent, or bait-and-switch
                files violates fair trade rules and may lead to account moderation or suspension.
              </p>
            </div>

            <div id="account" className="scroll-mt-20 py-4">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">
                <a href="#account" className="hover:text-[var(--aftloz-accent)]">
                  3. Account Responsibility
                </a>
              </h3>
              <p className="mt-1.5">
                You are responsible for activity under your Discord or Google sign-in on Aftloz,
                including demos dropped, messages sent, crew memberships, and trades completed.
              </p>
            </div>

            <div id="moderation" className="scroll-mt-20 py-4">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">
                <a href="#moderation" className="hover:text-[var(--aftloz-accent)]">
                  4. Content Removal &amp; Moderation
                </a>
              </h3>
              <p className="mt-1.5">
                Aftloz reserves the right to remove reported uploads, pause or cancel disputed
                trades, or suspend accounts that break community guidelines or applicable law.
              </p>
            </div>
          </div>
        </section>
      ) : activeTab === 'privacy' ? (
        <section aria-labelledby="privacy-heading" className="space-y-5">
          <div className="flex items-center gap-2">
            <Lock className="aftloz-accent-text h-4 w-4 shrink-0" aria-hidden="true" />
            <h2
              id="privacy-heading"
              className="font-display text-lg font-bold text-zinc-900 dark:text-white"
            >
              Privacy Policy
            </h2>
          </div>

          <div className="divide-y divide-zinc-200/70 text-xs leading-relaxed text-zinc-600 dark:divide-white/[0.07] dark:text-zinc-300">
            <div id="oauth-data" className="scroll-mt-20 py-4 first:pt-0">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">
                <a href="#oauth-data" className="hover:text-[var(--aftloz-accent)]">
                  1. Information We Collect &amp; OAuth Scope
                </a>
              </h3>
              <p className="mt-1.5">
                When you sign in with Discord or Google, we request basic identity scope only: your
                account identifier, email address (never shown publicly), avatar, and optional
                profile details such as your display name, handle, bio, country flag, socials, or
                crew affiliation. We do not access your private Discord servers, Google Drive, or
                contacts.
              </p>
            </div>

            <div id="hosting" className="scroll-mt-20 py-4">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">
                <a href="#hosting" className="hover:text-[var(--aftloz-accent)]">
                  2. Media &amp; Data Hosting
                </a>
              </h3>
              <p className="mt-1.5">
                Uploaded audio snippets, video demos, cover art, and Verify Vault files are hosted
                via Cloudinary. Profiles, trade rooms, messages, and community feed metadata are
                stored securely in Supabase.
              </p>
            </div>

            <div id="preferences" className="scroll-mt-20 py-4">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">
                <a href="#preferences" className="hover:text-[var(--aftloz-accent)]">
                  3. Local Preferences &amp; Sponsored Content
                </a>
              </h3>
              <p className="mt-1.5">
                Aftloz stores lightweight preferences such as your chosen studio theme and sidebar
                layout locally in your browser. Feed GIFs and sponsored placements are served
                through KLIPY.
              </p>
            </div>

            <div id="data-rights" className="scroll-mt-20 py-4">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">
                <a href="#data-rights" className="hover:text-[var(--aftloz-accent)]">
                  4. Data Deletion, Cache Lag &amp; Regional Requests
                </a>
              </h3>
              <p className="mt-1.5">
                You can delete your own uploads or permanently delete your account anytime from
                Settings. Account deletion immediately removes your profile and active records in
                Supabase; previously cached media files on Cloudinary or edge CDNs may take up to
                a short cache TTL window to fully purge. Depending on your region (including GDPR or
                CCPA rights), you may email{' '}
                <a
                  href={`mailto:${SUPPORT_EMAIL}`}
                  className="font-mono font-semibold text-zinc-900 underline underline-offset-2 hover:text-[var(--aftloz-accent)] dark:text-white"
                >
                  {SUPPORT_EMAIL}
                </a>{' '}
                to request access, correction, or removal of your personal data.
              </p>
            </div>
          </div>
        </section>
      ) : (
        <section aria-labelledby="dmca-heading" className="space-y-5">
          <div className="flex items-center gap-2">
            <ShieldAlert className="aftloz-accent-text h-4 w-4 shrink-0" aria-hidden="true" />
            <h2
              id="dmca-heading"
              className="font-display text-lg font-bold text-zinc-900 dark:text-white"
            >
              DMCA &amp; Copyright Takedown
            </h2>
          </div>

          <div className="space-y-4 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
            <p>
              Aftloz respects the intellectual property rights of creators and sound designers. If
              you believe your copyrighted audio, video, or artwork has been uploaded to Aftloz
              without authorization, email our support team so we can review and remove the material
              promptly.
            </p>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200/80 bg-zinc-50 p-4 dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Designated Copyright Contact
                </p>
                <a
                  href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('DMCA Takedown Notice — Aftloz')}`}
                  className="mt-1.5 inline-flex items-center gap-2 break-all font-mono text-sm font-semibold text-zinc-900 underline-offset-2 hover:underline dark:text-white"
                >
                  <Mail className="h-4 w-4 shrink-0 text-[var(--aftloz-accent)]" aria-hidden="true" />
                  <span>{SUPPORT_EMAIL}</span>
                </a>
              </div>
              <button
                type="button"
                onClick={() => void handleCopyEmail()}
                className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-lg border border-zinc-200/80 bg-white px-3 text-xs font-semibold text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-white/[0.1] dark:bg-[var(--aftloz-bg)] dark:text-zinc-200 dark:hover:bg-white/[0.06]"
              >
                {copiedEmail ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#34C782]" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copy Address</span>
                  </>
                )}
              </button>
            </div>

            <div className="space-y-2 pt-1">
              <p className="text-sm font-semibold text-zinc-900 dark:text-white">
                Please include in your takedown notice:
              </p>
              <ul className="list-disc space-y-1.5 pl-5">
                <li>
                  A description of the copyrighted work you own or are authorized to represent.
                </li>
                <li>
                  The exact URL, demo title, or uploader handle on Aftloz so we can locate the
                  material quickly.
                </li>
                <li>Your full name, organization (if applicable), and return email address.</li>
                <li>
                  A statement that you have a good-faith belief the disputed use is not authorized
                  by the copyright owner, its agent, or the law.
                </li>
                <li>
                  A statement that the information in your notice is accurate and that you are the
                  copyright owner or authorized to act on their behalf, accompanied by your
                  electronic or physical signature.
                </li>
              </ul>
            </div>

            <div className="divide-y divide-zinc-200/70 border-t border-zinc-200/70 pt-2 dark:divide-white/[0.07] dark:border-white/[0.07]">
              <div className="py-3">
                <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">
                  Counter-Notice Procedure
                </h3>
                <p className="mt-1">
                  If your upload was removed due to a mistake or misidentification, send a written
                  counter-notice to {SUPPORT_EMAIL} identifying the removed item, your contact
                  details, a good-faith statement explaining the error, and your signature.
                </p>
              </div>
              <div className="py-3">
                <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">
                  Repeat Infringers
                </h3>
                <p className="mt-1">
                  Aftloz may permanently terminate accounts that repeatedly upload unauthorized
                  copyrighted material or abuse the takedown process.
                </p>
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
