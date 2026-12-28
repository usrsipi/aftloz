import {
  Bug,
  Check,
  Copy,
  Lightbulb,
  Loader2,
  Mail,
  MessageSquarePlus,
  Send,
  X,
} from 'lucide-react';
import {motion} from 'motion/react';
import {useEffect, useState, type FormEvent} from 'react';
import {useToast} from '../../context/ToastContext';
import {siteRequestSchema} from '../../lib/validation';
import {
  AFTLOZ_DISCORD_URL,
  AFTLOZ_SUPPORT_EMAIL,
  buildSupportMailtoUrl,
  siteFeedbackService,
  type DirectFeedbackResult,
} from '../../services/siteFeedbackService';
import type {AuthProviderType} from '../../types/database';

interface SiteFeedbackModalProps {
  isOpen: boolean;
  userId: string | null;
  provider: AuthProviderType | null;
  username?: string | null;
  userEmail?: string | null;
  onClose: () => void;
  onRequireSignIn: (reason: string) => void;
}

type FeedbackKind = 'idea' | 'bug';

const SIMPLE_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function SiteFeedbackModal({
  isOpen,
  userId,
  provider,
  username = null,
  onClose,
  onRequireSignIn,
}: SiteFeedbackModalProps) {
  const {showError, showSuccess} = useToast();

  const [category, setCategory] = useState<FeedbackKind>('idea');
  const [replyEmail, setReplyEmail] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedConfirmation, setSubmittedConfirmation] = useState(false);
  const [fallbackResult, setFallbackResult] = useState<DirectFeedbackResult | null>(null);
  const [copiedEmail, setCopiedEmail] = useState(false);
  const [copiedBody, setCopiedBody] = useState(false);

  const web3FormsConfigured = siteFeedbackService.isWeb3FormsConfigured();

  useEffect(() => {
    if (!isOpen) return;
    setCategory('idea');
    setReplyEmail('');
    setDescription('');
    setSubmittedConfirmation(false);
    setFallbackResult(null);
    setCopiedEmail(false);
    setCopiedBody(false);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, submitting, onClose]);

  if (!isOpen) return null;

  const handleCopy = async (text: string, target: 'email' | 'body') => {
    try {
      await navigator.clipboard.writeText(text);
      if (target === 'email') {
        setCopiedEmail(true);
        window.setTimeout(() => setCopiedEmail(false), 1800);
      } else {
        setCopiedBody(true);
        window.setTimeout(() => setCopiedBody(false), 1800);
      }
    } catch {
      showError('Copy failed', `Email ${AFTLOZ_SUPPORT_EMAIL} directly.`);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!userId || !provider) {
      onRequireSignIn('Sign in to share an idea or report a bug.');
      return;
    }

    const trimmedEmail = replyEmail.trim();
    if (trimmedEmail && !SIMPLE_EMAIL_REGEX.test(trimmedEmail)) {
      showError('Invalid email', 'Enter a valid reply email address or leave it blank.');
      return;
    }

    const parsed = siteRequestSchema.safeParse({category, description});
    if (!parsed.success) {
      showError(
        'Check details',
        parsed.error.issues[0]?.message ?? 'Add a few more details.',
      );
      return;
    }

    setSubmitting(true);
    try {
      const result = await siteFeedbackService.sendFeedback({
        userId,
        provider,
        username,
        replyEmail: trimmedEmail || null,
        category: parsed.data.category,
        description: parsed.data.description,
      });

      if (result.deliveredVia === 'fallback') {
        setFallbackResult(result);
        return;
      }

      showSuccess(
        category === 'bug' ? 'Report emailed' : 'Suggestion emailed',
        'Sent directly to the Aftloz team.',
      );
      setSubmittedConfirmation(true);
    } catch (err) {
      const cleanHandle = (username ?? '').trim().replace(/^@+/, '') || 'member';
      const categoryLabel = parsed.data.category === 'bug' ? 'Bug Report' : 'Suggestion';
      const subject = `[Aftloz Request] ${categoryLabel} from @${cleanHandle}`;
      const messageBody = parsed.data.description;

      setFallbackResult({
        deliveredVia: 'fallback',
        fallbackEmail: AFTLOZ_SUPPORT_EMAIL,
        mailtoUrl: buildSupportMailtoUrl(subject, messageBody),
        subject,
        messageBody,
      });
      showError('Direct delivery unavailable', err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="site-feedback-title"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <motion.div
        initial={{opacity: 0, y: 16, scale: 0.98}}
        animate={{opacity: 1, y: 0, scale: 1}}
        transition={{duration: 0.2, ease: [0.16, 1, 0.3, 1]}}
        className="aftloz-card max-h-[92vh] w-full overflow-y-auto rounded-t-3xl border border-zinc-200/80 p-5 shadow-2xl sm:max-w-md sm:rounded-2xl sm:p-6 dark:border-white/[0.08]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="aftloz-accent-soft flex h-9 w-9 items-center justify-center rounded-xl border">
              <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="site-feedback-title"
                className="font-display text-base font-bold tracking-tight text-zinc-900 dark:text-white"
              >
                Suggest or Report
              </h2>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Sent directly to the Aftloz inbox
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close feedback modal"
            className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/[0.06] dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {submittedConfirmation ? (
          <div className="mt-5 space-y-4 rounded-xl border border-[#34C782]/35 bg-[#34C782]/10 p-5 text-center">
            <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-[#34C782]/20 text-[#1F7A50] dark:text-[#7CE0B0]">
              <Check className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <p className="font-display text-sm font-bold text-zinc-900 dark:text-white">
                {category === 'bug' ? 'Bug report received' : 'Suggestion sent'}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                Thanks for helping improve Aftloz. Our team will review your note soon.
              </p>
            </div>
            <div className="flex items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setDescription('');
                  setReplyEmail('');
                  setSubmittedConfirmation(false);
                }}
                className="min-h-[38px] rounded-xl border border-zinc-200/80 bg-white px-4 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-white/[0.1] dark:bg-[var(--aftloz-surface)] dark:text-zinc-200 dark:hover:bg-white/[0.06]"
              >
                Send Another
              </button>
              <button
                type="button"
                onClick={onClose}
                className="aftloz-accent-bg min-h-[38px] rounded-xl px-5 text-xs font-extrabold hover:brightness-105"
              >
                Done
              </button>
            </div>
          </div>
        ) : fallbackResult ? (
          <div className="mt-5 space-y-4">
            <div className="rounded-xl border border-zinc-200/80 bg-zinc-50 p-4 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)]">
              <div className="flex items-center gap-2 text-xs font-bold text-zinc-900 dark:text-white">
                <Mail className="aftloz-accent-text h-4 w-4 shrink-0" />
                <span>Send via Email</span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                {web3FormsConfigured
                  ? 'Direct form sending had a hiccup. Open your email app or send this straight to:'
                  : 'Direct form delivery is not configured yet. Send your note straight to:'}
              </p>

              <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-zinc-200/80 bg-white px-3 py-2 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)]">
                <a
                  href={`mailto:${fallbackResult.fallbackEmail}`}
                  className="truncate font-mono text-xs font-semibold text-zinc-900 underline decoration-zinc-400 underline-offset-2 dark:text-zinc-100"
                >
                  {fallbackResult.fallbackEmail}
                </a>
                <button
                  type="button"
                  onClick={() => void handleCopy(fallbackResult.fallbackEmail, 'email')}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md border border-zinc-200 px-2 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-white/[0.1] dark:text-zinc-200 dark:hover:bg-white/[0.06]"
                >
                  {copiedEmail ? (
                    <>
                      <Check className="h-3 w-3 text-[#8BA695]" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <a
                href={fallbackResult.mailtoUrl}
                className="aftloz-accent-bg flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-xl px-4 text-xs font-bold transition-all hover:brightness-105"
              >
                <Mail className="h-4 w-4" />
                <span>Open Email App</span>
              </a>
              <button
                type="button"
                onClick={() =>
                  void handleCopy(
                    `${fallbackResult.subject}\n\n${fallbackResult.messageBody}`,
                    'body',
                  )
                }
                className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-zinc-200/80 px-4 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-white/[0.08] dark:text-zinc-200 dark:hover:bg-white/[0.06]"
              >
                {copiedBody ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#8BA695]" />
                    <span>Message Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copy Message</span>
                  </>
                )}
              </button>
            </div>

            <button
              type="button"
              onClick={() => setFallbackResult(null)}
              className="w-full text-center text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white"
            >
              Back to editor
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-zinc-200/80 bg-zinc-100 p-1 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)]">
              <button
                type="button"
                onClick={() => setCategory('idea')}
                className={`relative flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  category === 'idea'
                    ? 'text-zinc-900 dark:text-white'
                    : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                }`}
              >
                {category === 'idea' ? (
                  <motion.span
                    layoutId="feedback-kind-pill"
                    transition={{type: 'spring', stiffness: 440, damping: 32}}
                    className="pointer-events-none absolute inset-0 rounded-lg bg-white shadow-sm dark:bg-[var(--aftloz-surface)]"
                  />
                ) : null}
                <Lightbulb className="relative z-10 h-3.5 w-3.5" />
                <span className="relative z-10">Suggestion</span>
              </button>

              <button
                type="button"
                onClick={() => setCategory('bug')}
                className={`relative flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  category === 'bug'
                    ? 'text-zinc-900 dark:text-white'
                    : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                }`}
              >
                {category === 'bug' ? (
                  <motion.span
                    layoutId="feedback-kind-pill"
                    transition={{type: 'spring', stiffness: 440, damping: 32}}
                    className="pointer-events-none absolute inset-0 rounded-lg bg-white shadow-sm dark:bg-[var(--aftloz-surface)]"
                  />
                ) : null}
                <Bug className="relative z-10 h-3.5 w-3.5" />
                <span className="relative z-10">Bug Report</span>
              </button>
            </div>

            <div>
              <label
                htmlFor="site-feedback-reply-email"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                Your Email (for a reply){' '}
                <span className="font-normal text-zinc-400 dark:text-[#a1a1aa]">
                  — optional
                </span>
              </label>
              <input
                id="site-feedback-reply-email"
                type="email"
                inputMode="email"
                autoComplete="email"
                value={replyEmail}
                onChange={(e) => setReplyEmail(e.target.value)}
                placeholder="you@example.com"
                disabled={submitting}
                className="mt-1.5 min-h-[40px] w-full rounded-xl border border-zinc-200/80 bg-zinc-50 px-3.5 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[var(--aftloz-accent)] focus:outline-none dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-100"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="site-feedback-desc"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  {category === 'bug' ? 'What happened?' : 'Your suggestion'}
                </label>
                <span className="font-mono text-[10px] tabular-nums text-zinc-400 dark:text-zinc-500">
                  {description.length}/800
                </span>
              </div>
              <textarea
                id="site-feedback-desc"
                rows={4}
                maxLength={800}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={
                  category === 'bug'
                    ? 'Describe the issue and your device...'
                    : 'Share a feature idea or improvement...'
                }
                className="mt-1.5 w-full rounded-xl border border-zinc-200/80 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[var(--aftloz-accent)] focus:outline-none dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-100"
              />
            </div>

            <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/80 px-3.5 py-2.5 text-xs leading-relaxed text-zinc-600 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)] dark:text-zinc-400">
              Need to send a screenshot or video? Email{' '}
              <a
                href={`mailto:${AFTLOZ_SUPPORT_EMAIL}`}
                className="font-semibold text-zinc-900 underline decoration-zinc-400 underline-offset-2 hover:text-[var(--aftloz-accent)] dark:text-zinc-200"
              >
                {AFTLOZ_SUPPORT_EMAIL}
              </a>{' '}
              or drop it in our{' '}
              <a
                href={AFTLOZ_DISCORD_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-zinc-900 underline decoration-zinc-400 underline-offset-2 hover:text-[var(--aftloz-accent)] dark:text-zinc-200"
              >
                Discord
              </a>
              .
            </div>

            {!web3FormsConfigured ? (
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Email fallback active: submitting prepares an email to{' '}
                <a
                  href={`mailto:${AFTLOZ_SUPPORT_EMAIL}`}
                  className="font-mono underline underline-offset-2"
                >
                  {AFTLOZ_SUPPORT_EMAIL}
                </a>
                .
              </p>
            ) : null}

            <button
              type="submit"
              disabled={submitting || description.trim().length < 5}
              className="aftloz-accent-bg flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-extrabold transition-all hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" aria-hidden="true" />
              )}
              <span>
                {submitting
                  ? 'Sending...'
                  : category === 'bug'
                    ? 'Submit Report'
                    : 'Send Suggestion'}
              </span>
            </button>
          </form>
        )}
      </motion.div>
    </div>
  );
}
