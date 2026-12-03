import {Loader2, Palette, Pencil, Tag, X} from 'lucide-react';
import {useEffect, useState, type FormEvent} from 'react';
import {useToast} from '../../context/ToastContext';
import {COVER_THEMES} from '../../lib/coverThemes';
import {genreNameSchema} from '../../lib/validation';
import {genreService} from '../../services/genreService';
import {tradezService} from '../../services/tradezService';
import {
  UNDETERMINED_GENRE,
  type AuthProviderType,
  type TrackWithDetails,
} from '../../types/database';

interface EditTrackModalProps {
  track: TrackWithDetails | null;
  userId: string;
  provider: AuthProviderType;
  isOwner: boolean;
  approvedGenres: string[];
  onClose: () => void;
  onTrackUpdated: (updated: {
    id: string;
    title: string;
    description: string | null;
    genre: string;
    cover_theme?: string | null;
  }) => void;
}

export function EditTrackModal({
  track,
  userId,
  provider,
  isOwner,
  approvedGenres,
  onClose,
  onTrackUpdated,
}: EditTrackModalProps) {
  const {showError, showSuccess} = useToast();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [genreChoice, setGenreChoice] = useState<string>(UNDETERMINED_GENRE);
  const [customGenre, setCustomGenre] = useState('');
  const [coverTheme, setCoverTheme] = useState<string>(COVER_THEMES[0].id);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!track) return;
    setTitle(track.title);
    setDescription(track.description ?? '');
    setCoverTheme(track.cover_theme ?? COVER_THEMES[0].id);
    const currentGenre = track.genre?.trim() || UNDETERMINED_GENRE;
    if (
      currentGenre === UNDETERMINED_GENRE ||
      approvedGenres.includes(currentGenre)
    ) {
      setGenreChoice(currentGenre);
      setCustomGenre('');
    } else {
      setGenreChoice('__other__');
      setCustomGenre(currentGenre);
    }
    setFormError(null);
  }, [track, approvedGenres]);

  if (!track) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setFormError(null);

    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setFormError('Title is required.');
      return;
    }

    let nextGenre = genreChoice;
    let pendingGenreRequest: string | null = null;

    if (genreChoice === '__other__') {
      const parsed = genreNameSchema.safeParse(customGenre);
      if (!parsed.success) {
        setFormError(parsed.error.issues[0]?.message ?? 'Enter a valid genre name.');
        return;
      }
      if (isOwner) {
        nextGenre = parsed.data;
      } else {
        nextGenre = UNDETERMINED_GENRE;
        pendingGenreRequest = parsed.data;
      }
    }

    setSaving(true);
    try {
      const updated = await tradezService.updateTrack({
        trackId: track.id,
        userId,
        provider,
        isOwner,
        title: cleanTitle,
        description: description.trim() ? description.trim() : null,
        genre: nextGenre,
        coverTheme,
      });

      if (pendingGenreRequest) {
        await genreService.submitGenreRequest({
          userId,
          provider,
          requestedGenre: pendingGenreRequest,
          trackId: track.id,
          trackTitle: updated.title,
          mediaType: track.media_type,
        });
      }

      onTrackUpdated({
        id: track.id,
        title: updated.title,
        description: updated.description,
        genre: updated.genre ?? nextGenre,
        cover_theme: updated.cover_theme ?? coverTheme,
      });

      showSuccess(
        'Demo updated',
        pendingGenreRequest
          ? `Genre "${pendingGenreRequest}" requested for review.`
          : `"${updated.title}" saved.`,
      );
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not update demo.';
      setFormError(msg);
      showError('Update failed', msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-track-title"
    >
      <div className="max-h-[90vh] w-full overflow-y-auto rounded-t-3xl border border-zinc-200 bg-white p-5 shadow-2xl sm:max-w-lg sm:rounded-2xl sm:p-6 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="aftloz-accent-soft flex h-9 w-9 items-center justify-center rounded-xl">
              <Pencil className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="edit-track-title"
                className="font-display text-lg font-extrabold text-zinc-900 dark:text-white"
              >
                Edit {track.media_type === 'video' ? 'Video Demo' : 'Audio Demo'}
              </h2>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                {isOwner ? 'Owner edit control' : 'Update post title, notes, or genre'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close edit modal"
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="edit-track-title-input"
              className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
            >
              Title <span className="text-[#FF4D5A]">*</span>
            </label>
            <input
              id="edit-track-title-input"
              type="text"
              maxLength={80}
              required
              disabled={saving}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-sm text-zinc-900 focus:border-[var(--aftloz-accent)] focus:outline-none dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-zinc-100"
            />
          </div>

          <div>
            <label
              htmlFor="edit-track-notes-input"
              className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
            >
              Notes
            </label>
            <textarea
              id="edit-track-notes-input"
              rows={3}
              maxLength={400}
              disabled={saving}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-900 focus:border-[var(--aftloz-accent)] focus:outline-none dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-zinc-100"
            />
          </div>

          <div>
            <span className="flex items-center gap-1.5 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              <Palette className="aftloz-accent-text h-3.5 w-3.5" aria-hidden="true" />
              <span>Glow Theme</span>
            </span>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {COVER_THEMES.map((theme) => (
                <button
                  key={theme.id}
                  type="button"
                  onClick={() => setCoverTheme(theme.id)}
                  title={theme.label}
                  className={`h-8 w-8 rounded-lg border transition-transform hover:scale-105 ${
                    coverTheme === theme.id
                      ? 'scale-105 border-white ring-2 ring-[var(--aftloz-accent)]'
                      : 'border-white/20 opacity-80'
                  }`}
                  style={{background: theme.gradient}}
                />
              ))}
            </div>
          </div>

          <div>
            <label
              htmlFor="edit-track-genre-select"
              className="flex items-center gap-1.5 text-xs font-semibold text-zinc-700 dark:text-zinc-300"
            >
              <Tag className="aftloz-accent-text h-3.5 w-3.5" aria-hidden="true" />
              <span>Genre</span>
            </label>
            <select
              id="edit-track-genre-select"
              disabled={saving}
              value={genreChoice}
              onChange={(e) => setGenreChoice(e.target.value)}
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-900 focus:border-[var(--aftloz-accent)] focus:outline-none dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-zinc-100"
            >
              {approvedGenres.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
              <option value={UNDETERMINED_GENRE}>Undetermined</option>
              <option value="__other__">
                {isOwner ? 'Custom genre' : 'Other (Request New Genre)'}
              </option>
            </select>

            {genreChoice === '__other__' ? (
              <input
                type="text"
                maxLength={40}
                disabled={saving}
                value={customGenre}
                onChange={(e) => setCustomGenre(e.target.value)}
                placeholder="Enter genre name (e.g. Island Bass)"
                className="mt-2 min-h-[44px] w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-sm text-zinc-900 focus:border-[var(--aftloz-accent)] focus:outline-none dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-zinc-100"
              />
            ) : null}
          </div>

          {formError ? (
            <p className="rounded-xl border border-[#FF4D5A]/55 bg-[#FF4D5A]/15 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-200">
              {formError}
            </p>
          ) : null}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="min-h-[42px] rounded-xl px-4 text-xs font-semibold text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="aftloz-accent-bg inline-flex min-h-[42px] items-center gap-2 rounded-xl px-5 text-xs font-extrabold hover:brightness-110 disabled:opacity-50"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              <span>{saving ? 'Saving...' : 'Save Changes'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
