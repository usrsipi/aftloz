import {CheckCircle2, Loader2, ShieldPlus, X} from 'lucide-react';
import {useEffect, useState, type FormEvent} from 'react';
import {useToast} from '../../context/ToastContext';
import {crewRequestSchema} from '../../lib/validation';
import {crewService} from '../../services/crewService';
import type {AuthProviderType} from '../../types/database';

interface RequestCrewModalProps {
  isOpen: boolean;
  userId: string;
  provider: AuthProviderType;
  onClose: () => void;
}

export function RequestCrewModal({
  isOpen,
  userId,
  provider,
  onClose,
}: RequestCrewModalProps) {
  const {showError, showSuccess} = useToast();

  const [crewName, setCrewName] = useState('');
  const [crewLocation, setCrewLocation] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedCrewName, setSubmittedCrewName] = useState<string | null>(
    null,
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setErrorMsg(null);
      setSubmittedCrewName(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleClose = () => {
    if (submitting) return;
    setCrewName('');
    setCrewLocation('');
    setDescription('');
    setErrorMsg(null);
    setSubmittedCrewName(null);
    onClose();
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const parsed = crewRequestSchema.safeParse({
      crewName,
      crewLocation,
      description,
    });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? 'Check your crew details.');
      return;
    }

    setSubmitting(true);
    try {
      await crewService.submitCrewRequest({
        userId,
        provider,
        crewName: parsed.data.crewName,
        crewLocation: parsed.data.crewLocation,
        description: parsed.data.description,
      });
      setSubmittedCrewName(parsed.data.crewName);
      showSuccess(
        'Crew request sent',
        `"${parsed.data.crewName}" submitted to @usrsipi`,
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Could not send crew request.';
      setErrorMsg(msg);
      showError('Request failed', msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Request a Crew"
    >
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]">
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4 dark:border-[#1f2432]">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FFB800]/15 text-amber-700 dark:text-[#FFB800]">
              <ShieldPlus className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-extrabold text-zinc-900 dark:text-white">
                Request a Crew
              </h2>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Apply to launch an official crew hub on AFTLOZ
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            disabled={submitting}
            aria-label="Close modal"
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-50 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {submittedCrewName ? (
          <div className="space-y-4 p-6 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-500">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div>
              <h3 className="font-display text-lg font-extrabold text-zinc-900 dark:text-white">
                Request Received!
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                Your crew application for <strong>{submittedCrewName}</strong> has been sent to{' '}
                <strong className="text-cyan-600 dark:text-[#00F0FF]">@usrsipi</strong> for review.
              </p>
            </div>
            <button
              type="button"
              onClick={handleClose}
              className="min-h-[44px] w-full rounded-xl bg-[#00F0FF] px-5 text-sm font-extrabold text-[#05080d] hover:brightness-110"
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 p-5">
            <div>
              <label
                htmlFor="crew-name-input"
                className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
              >
                Crew Name
              </label>
              <input
                id="crew-name-input"
                type="text"
                maxLength={60}
                required
                value={crewName}
                onChange={(e) => {
                  setCrewName(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="e.g. Southside Bass Syndicate"
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#00F0FF] focus:outline-none dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-zinc-100 dark:placeholder:text-zinc-500"
              />
            </div>

            <div>
              <label
                htmlFor="crew-location-input"
                className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
              >
                Crew Location
              </label>
              <input
                id="crew-location-input"
                type="text"
                maxLength={80}
                required
                value={crewLocation}
                onChange={(e) => {
                  setCrewLocation(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="e.g. Tonga, Auckland, South Auckland, Sydney, Hawaii"
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#00F0FF] focus:outline-none dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-zinc-100 dark:placeholder:text-zinc-500"
              />
            </div>

            <div>
              <label
                htmlFor="crew-bio-input"
                className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
              >
                Crew Bio / Sound Style
              </label>
              <textarea
                id="crew-bio-input"
                rows={3}
                maxLength={400}
                required
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="Describe your sound-system crew, active members, or genres..."
                className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#00F0FF] focus:outline-none dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-zinc-100 dark:placeholder:text-zinc-500"
              />
              <p className="mt-1 text-right font-mono text-[10px] text-zinc-400 dark:text-zinc-500">
                {description.length}/400
              </p>
            </div>

            {errorMsg ? (
              <p className="rounded-xl border border-[#FF4D5A]/35 bg-[#FF4D5A]/10 px-3.5 py-2.5 text-xs font-medium text-rose-600 dark:text-rose-300">
                {errorMsg}
              </p>
            ) : null}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={handleClose}
                disabled={submitting}
                className="min-h-[44px] rounded-xl border border-zinc-200 px-4 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="flex min-h-[44px] items-center gap-2 rounded-xl bg-[#00F0FF] px-5 text-xs font-extrabold text-[#05080d] shadow-md shadow-[#00F0FF]/20 hover:brightness-110 disabled:opacity-50"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ShieldPlus className="h-4 w-4" />
                )}
                <span>{submitting ? 'Submitting...' : 'Submit Request'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
