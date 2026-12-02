import {MessageSquarePlus, Send, X} from 'lucide-react';
import {useEffect, useState, type FormEvent} from 'react';
import {useToast} from '../../context/ToastContext';
import {siteRequestSchema} from '../../lib/validation';
import {siteFeedbackService} from '../../services/siteFeedbackService';
import type {AuthProviderType, SiteRequestCategory} from '../../types/database';

interface SiteFeedbackModalProps {
  isOpen: boolean;
  userId: string | null;
  provider: AuthProviderType | null;
  isOwnerActor?: boolean;
  onClose: () => void;
  onRequireSignIn: (reason: string) => void;
}

const CATEGORIES: Array<{value: SiteRequestCategory; label: string}> = [
  {value: 'edit', label: 'Edit'},
  {value: 'change', label: 'Change'},
  {value: 'remove', label: 'Remove'},
  {value: 'idea', label: 'Idea / Bug'},
];

export function SiteFeedbackModal({
  isOpen,
  userId,
  provider,
  isOwnerActor = false,
  onClose,
  onRequireSignIn,
}: SiteFeedbackModalProps) {
  const {showError, showSuccess} = useToast();
  const [category, setCategory] = useState<SiteRequestCategory>('idea');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setCategory('idea');
    setDescription('');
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

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!userId || !provider) {
      onRequireSignIn('Sign in to send a site suggestion.');
      return;
    }

    const parsed = siteRequestSchema.safeParse({category, description});
    if (!parsed.success) {
      showError(
        'Check your request',
        parsed.error.issues[0]?.message ?? 'Add a few more details.',
      );
      return;
    }

    setSubmitting(true);
    try {
      await siteFeedbackService.submitSiteRequest({
        userId,
        provider,
        category: parsed.data.category,
        description: parsed.data.description,
        isOwnerActor,
      });
      showSuccess('Sent to Owner', 'Thanks for helping shape AFTLOZ.');
      onClose();
    } catch (err) {
      showError('Could not send request', err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="site-feedback-title"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        className="w-full rounded-t-3xl border border-zinc-200 bg-white p-5 shadow-2xl sm:max-w-md sm:rounded-2xl sm:p-6 dark:border-[#1f2432] dark:bg-[#11141c]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#00F0FF]/35 bg-[#00F0FF]/10 text-cyan-700 dark:text-[#00F0FF]">
              <MessageSquarePlus className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="site-feedback-title"
                className="font-display text-base font-extrabold text-zinc-900 dark:text-white"
              >
                Suggest / Request Site Change
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Goes straight to the AFTLOZ owner.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close feedback modal"
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              Type
            </p>
            <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {CATEGORIES.map((c) => {
                const active = category === c.value;
                return (
                  <button
                    key={c.value}
                    type="button"
                    onClick={() => setCategory(c.value)}
                    className={`min-h-[40px] rounded-xl border px-2.5 text-xs font-bold transition-all whitespace-nowrap ${
                      active
                        ? 'border-[#00F0FF] bg-[#00F0FF]/15 text-cyan-700 dark:text-[#00F0FF]'
                        : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-[#090a0f] dark:text-zinc-300 dark:hover:bg-zinc-800'
                    }`}
                  >
                    {c.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label
              htmlFor="site-feedback-desc"
              className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
            >
              Details
            </label>
            <textarea
              id="site-feedback-desc"
              rows={4}
              maxLength={800}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What should we add, change, or fix?"
              className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#00F0FF] focus:outline-none dark:border-zinc-800 dark:bg-[#090a0f] dark:text-zinc-100"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#00F0FF] px-4 text-sm font-extrabold text-[#05080d] hover:brightness-110 disabled:opacity-50"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            <span>{submitting ? 'Sending...' : 'Send Request'}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
