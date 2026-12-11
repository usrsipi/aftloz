import {ArrowLeft, FileText, Mail, ShieldAlert} from 'lucide-react';
import {useEffect} from 'react';

interface TermsViewProps {
  initialSection?: 'terms' | 'dmca';
  onBack?: () => void;
}

const SUPPORT_EMAIL = 'aftloz-support@googlegroups.com';

export function TermsView({initialSection = 'terms', onBack}: TermsViewProps) {
  useEffect(() => {
    if (initialSection === 'dmca') {
      const el = document.getElementById('dmca-policy');
      if (el) {
        el.scrollIntoView({behavior: 'smooth', block: 'start'});
      }
    }
  }, [initialSection]);

  return (
    <div className="mx-auto max-w-3xl divide-y divide-zinc-200/70 dark:divide-white/[0.06]">
      <header className="pb-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="aftloz-accent-soft flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border">
              <FileText className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <div>
              <h1 className="font-display text-2xl font-extrabold tracking-tight text-zinc-900 dark:text-white">
                Terms &amp; DMCA Policy
              </h1>
              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                Community rules, Verify Vault conduct, and copyright takedown notice instructions
              </p>
            </div>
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
      </header>

      {/* Terms of Service */}
      <section aria-labelledby="terms-heading" className="space-y-4 py-7">
        <h2
          id="terms-heading"
          className="font-display text-lg font-bold text-zinc-900 dark:text-white"
        >
          Terms of Service
        </h2>

        <div className="space-y-3 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
          <div className="aftloz-card rounded-xl border border-zinc-200/80 p-4 dark:border-white/[0.07]">
            <h3 className="font-bold text-zinc-900 dark:text-white">
              1. Community Conduct &amp; Uploads
            </h3>
            <p className="mt-1">
              Only upload audio demos, stems, video clips, and artwork that you created or have
              permission to share. Do not impersonate other producers or upload malware, spam, or
              harassing content.
            </p>
          </div>

          <div className="aftloz-card rounded-xl border border-zinc-200/80 p-4 dark:border-white/[0.07]">
            <h3 className="font-bold text-zinc-900 dark:text-white">
              2. Fair Trading &amp; Verify Vault
            </h3>
            <p className="mt-1">
              Both members in a Verify Vault trade must upload genuine, full-length tracks matching
              the agreed demo. Uploading corrupt, silent, or bait-and-switch files violates fair
              trade rules and may lead to account moderation.
            </p>
          </div>

          <div className="aftloz-card rounded-xl border border-zinc-200/80 p-4 dark:border-white/[0.07]">
            <h3 className="font-bold text-zinc-900 dark:text-white">
              3. Content Removal &amp; Moderation
            </h3>
            <p className="mt-1">
              Aftloz reserves the right to remove reported uploads, resolve trade disputes, or
              suspend accounts that break community guidelines or applicable law.
            </p>
          </div>
        </div>
      </section>

      {/* DMCA Takedown Policy */}
      <section
        id="dmca-policy"
        aria-labelledby="dmca-heading"
        className="space-y-4 py-7"
      >
        <div className="flex items-center gap-2.5">
          <ShieldAlert className="aftloz-accent-text h-4.5 w-4.5 shrink-0" aria-hidden="true" />
          <h2
            id="dmca-heading"
            className="font-display text-lg font-bold text-zinc-900 dark:text-white"
          >
            DMCA &amp; Copyright Takedown Policy
          </h2>
        </div>

        <div className="aftloz-card space-y-4 rounded-2xl border border-zinc-200/80 p-5 text-xs leading-relaxed text-zinc-600 dark:border-white/[0.07] dark:text-zinc-300">
          <p>
            Aftloz respects the intellectual property rights of creators and sound designers. If you
            believe your copyrighted audio, video, or artwork has been uploaded to Aftloz without
            authorization, please email our support team so we can review and remove the material
            promptly.
          </p>

          <div className="rounded-xl border border-[var(--aftloz-accent-border)] bg-[var(--aftloz-accent-soft)] p-3.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--aftloz-accent)]">
              Designated Copyright Contact
            </p>
            <a
              href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('DMCA Takedown Notice — Aftloz')}`}
              className="mt-1 inline-flex items-center gap-2 font-mono text-sm font-bold text-zinc-900 underline-offset-2 hover:underline dark:text-white"
            >
              <Mail className="h-4 w-4 text-[var(--aftloz-accent)]" aria-hidden="true" />
              <span>{SUPPORT_EMAIL}</span>
            </a>
          </div>

          <div className="space-y-2">
            <p className="font-semibold text-zinc-900 dark:text-white">
              Please include the following in your takedown request:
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
                A statement that you have a good-faith belief the disputed use is not authorized by
                the copyright owner, its agent, or the law.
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
    </div>
  );
}
