import {Loader2, Tag, X} from 'lucide-react';
import {useEffect, useState, type FormEvent} from 'react';
import {useToast} from '../../context/ToastContext';
import {genreNameSchema} from '../../lib/validation';
import {genreService} from '../../services/genreService';
import type {AuthProviderType, TrackWithDetails} from '../../types/database';

interface SuggestGenreModalProps {
  track: TrackWithDetails | null;
  userId: string;
  provider: AuthProviderType;
  approvedGenres: string[];
  onClose: () => void;
}

export function SuggestGenreModal({
  track,
  userId,
  provider,
  approvedGenres,
  onClose,
}: SuggestGenreModalProps) {
  const {showError, showSuccess} = useToast();
  const [selected, setSelected] = useState<string>('');
  const [customGenre, setCustomGenre] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!track) return;
    setSelected(approvedGenres[0] ?? '__other__');
    setCustomGenre('');
    setErrorMsg(null);
  }, [track, approvedGenres]);

  if (!track) return null;

  const isCustom = selected === '__other__';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg(null);

    let finalGenre = selected;
    if (isCustom) {
      const parsed = genreNameSchema.safeParse(customGenre);
      if (!parsed.success) {
        setErrorMsg(parsed.error.issues[0]?.message ?? 'Enter a valid genre name.');
        return;
      }
      finalGenre = parsed.data;
    }

    setSubmitting(true);
    try {
      await genreService.submitGenreSuggestion({
        trackId: track.id,
        trackTitle: track.title,
        mediaType: track.media_type,
        suggesterId: userId,
        suggesterProvider: provider,
        suggestedGenre: finalGenre,
        isNewGenre:
          isCustom &&
          !approvedGenres.some((g) => g.toLowerCase() === finalGenre.toLowerCase()),
      });

      showSuccess(
        'Genre suggestion sent',
        `Suggested "${finalGenre}" for "${track.title}".`,
      );
      onClose();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Could not send genre suggestion.';
      setErrorMsg(msg);
      showError('Suggestion failed', msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="suggest-genre-title"
    >
      <div className="max-h-[90vh] w-full overflow-y-auto rounded-t-3xl border border-zinc-200 bg-white p-5 shadow-2xl sm:max-w-md sm:rounded-2xl sm:p-6 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#C9B086]/15 text-[#C9B086]">
              <Tag className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="suggest-genre-title"
                className="font-display text-lg font-extrabold text-zinc-900 dark:text-white"
              >
                Suggest Genre
              </h2>
              <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                For &quot;{track.title}&quot;
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close modal"
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="grid grid-cols-2 gap-2">
            {approvedGenres.map((genre) => {
              const active = selected === genre;
              return (
                <button
                  key={genre}
                  type="button"
                  disabled={submitting}
                  onClick={() => setSelected(genre)}
                  className={`min-h-[42px] rounded-xl border px-3 text-xs font-bold transition-colors ${
                    active
                      ? 'border-[var(--aftloz-accent)] bg-[var(--aftloz-accent-soft)] text-[var(--aftloz-accent)]'
                      : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-300 dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-zinc-300'
                  }`}
                >
                  {genre}
                </button>
              );
            })}
            <button
              type="button"
              disabled={submitting}
              onClick={() => setSelected('__other__')}
              className={`col-span-2 min-h-[42px] rounded-xl border px-3 text-xs font-bold transition-colors ${
                isCustom
                  ? 'border-[#C9B086] bg-[#C9B086]/15 text-[#7A613E] dark:text-[#C9B086]'
                  : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-300 dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-zinc-300'
              }`}
            >
              Other (Propose a New Genre)
            </button>
          </div>

          {isCustom ? (
            <div>
              <label
                htmlFor="suggest-custom-genre"
                className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
              >
                New Genre Name
              </label>
              <input
                id="suggest-custom-genre"
                type="text"
                maxLength={40}
                disabled={submitting}
                value={customGenre}
                onChange={(e) => setCustomGenre(e.target.value)}
                placeholder="e.g. Island Bass"
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-sm text-zinc-900 focus:border-[var(--aftloz-accent)] focus:outline-none dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-zinc-100"
              />
            </div>
          ) : null}

          {errorMsg ? (
            <p className="rounded-xl border border-[#B87A70]/55 bg-[#B87A70]/15 px-3.5 py-2.5 text-xs font-semibold text-[#8C5249] dark:text-[#D19E95]">
              {errorMsg}
            </p>
          ) : null}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="min-h-[42px] rounded-xl px-4 text-xs font-semibold text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#C9B086] px-5 text-xs font-extrabold text-[#05080d] hover:brightness-110 disabled:opacity-50"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              <span>{submitting ? 'Sending...' : 'Send Suggestion'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
