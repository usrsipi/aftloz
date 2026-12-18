import {ArrowLeft, FileText, Lock, Mail, ShieldAlert} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import type {LegalSection} from '../../lib/routing';

interface TermsViewProps {
  initialSection?: LegalSection;
  onSectionChange?: (section: LegalSection) => void;
  onBack?: () => void;
}

const SUPPORT_EMAIL = 'aftloz-support@googlegroups.com';

const LEGAL_TABS: ReadonlyArray<{id: LegalSection; label: string}> = [
  {id: 'terms', label: 'Terms'},
  {id: 'privacy', label: 'Privacy'},
  {id: 'dmca', label: 'DMCA'},
];

export function TermsView({
  initialSection = 'terms',
  onSectionChange,
  onBack,
}: TermsViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [activeTab, setActiveTab] = useState<LegalSection>(initialSection);

  useEffect(() => {
    setActiveTab(initialSection);
  }, [initialSection]);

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
    onSectionChange?.(tab);
  };

  return (
    <div ref={containerRef} className="mx-auto max-w-3xl space-y-6 pb-8">
      <header className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-zinc-900 dark:text-white">
            Legal &amp; Policies
          </h1>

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
            <div className="py-4 first:pt-0">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">
                1. Community Conduct &amp; Uploads
              </h3>
              <p className="mt-1.5">
                Only upload audio demos, stems, video clips, and artwork that you created or have
                permission to share. Do not impersonate other producers or upload malware, spam, or
                harassing content.
              </p>
            </div>

            <div className="py-4">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">
                2. Fair Trading &amp; Verify Vault
              </h3>
              <p className="mt-1.5">
                Both members in a Verify Vault trade must upload genuine, full-length tracks
                matching the agreed demo. Uploading corrupt, silent, or bait-and-switch files
                violates fair trade rules and may lead to account moderation or suspension.
              </p>
            </div>

            <div className="py-4">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">
                3. Account Responsibility
              </h3>
              <p className="mt-1.5">
                You are responsible for activity under your Discord or Google sign-in on Aftloz,
                including demos dropped, messages sent, and trades completed.
              </p>
            </div>

            <div className="py-4">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">
                4. Content Removal &amp; Moderation
              </h3>
              <p className="mt-1.5">
                Aftloz reserves the right to remove reported uploads, resolve trade disputes, or
                suspend accounts that break community guidelines or applicable law.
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
            <div className="py-4 first:pt-0">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">
                1. Information We Collect
              </h3>
              <p className="mt-1.5">
                When you sign in with Discord or Google, we store your basic account identifier,
                chosen Aftloz handle, display name, avatar, and any profile details you add (such as
                bio or crew affiliation).
              </p>
            </div>

            <div className="py-4">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">
                2. Media &amp; Data Hosting
              </h3>
              <p className="mt-1.5">
                Uploaded audio snippets, video demos, cover art, and Verify Vault files are hosted
                via Cloudinary. Profiles, trade rooms, messages, and community feed metadata are
                stored securely in Supabase.
              </p>
            </div>

            <div className="py-4">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">
                3. Local Preferences &amp; Sponsored Content
              </h3>
              <p className="mt-1.5">
                Aftloz stores lightweight preferences such as your chosen studio theme and Lite Mode
                setting locally in your browser. Feed GIFs and sponsored placements are served
                through KLIPY.
              </p>
            </div>

            <div className="py-4">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">
                4. Data Deletion &amp; Contact
              </h3>
              <p className="mt-1.5">
                You can delete your own uploads or permanently delete your account anytime from
                Settings. For privacy questions or data removal requests, email{' '}
                <a
                  href={`mailto:${SUPPORT_EMAIL}`}
                  className="font-mono font-semibold text-zinc-900 underline underline-offset-2 hover:text-[var(--aftloz-accent)] dark:text-white"
                >
                  {SUPPORT_EMAIL}
                </a>
                .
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

            <div className="rounded-xl border border-zinc-200/80 bg-zinc-50 p-4 dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Designated Copyright Contact
              </p>
              <a
                href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('DMCA Takedown Notice — Aftloz')}`}
                className="mt-1.5 inline-flex items-center gap-2 font-mono text-sm font-semibold text-zinc-900 underline-offset-2 hover:underline dark:text-white"
              >
                <Mail className="h-4 w-4 text-[var(--aftloz-accent)]" aria-hidden="true" />
                <span>{SUPPORT_EMAIL}</span>
              </a>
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
          </div>
        </section>
      )}
    </div>
  );
}
