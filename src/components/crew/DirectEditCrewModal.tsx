import {
  Crown,
  Image as ImageIcon,
  Loader2,
  X,
} from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import {useToast} from '../../context/ToastContext';
import {formatFileSize} from '../../lib/formatters';
import {crewRequestSchema, isSafeHttpUrl} from '../../lib/validation';
import {crewService} from '../../services/crewService';
import {uploadService} from '../../services/uploadService';
import type {CrewRequestRecord, CrewType} from '../../types/database';

interface DirectEditCrewModalProps {
  crew: CrewRequestRecord;
  onClose: () => void;
  onSaved: (updated: CrewRequestRecord) => void;
}

const CREW_TYPE_OPTIONS: ReadonlyArray<{value: CrewType; label: string}> = [
  {value: 'bass', label: 'Bass Crew'},
  {value: 'siren', label: 'Siren Crew'},
  {value: 'both', label: 'Bass / Siren Crew'},
];

export function DirectEditCrewModal({
  crew,
  onClose,
  onSaved,
}: DirectEditCrewModalProps) {
  const {showError, showSuccess} = useToast();
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  const [crewName, setCrewName] = useState(crew.crew_name);
  const [crewTag, setCrewTag] = useState(crew.crew_tag ?? '');
  const [crewLocation, setCrewLocation] = useState(crew.crew_location ?? '');
  const [crewType, setCrewType] = useState<CrewType>(crew.crew_type ?? 'both');
  const [description, setDescription] = useState(crew.description ?? '');
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreviewUrl, setLogoPreviewUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setCrewName(crew.crew_name);
    setCrewTag(crew.crew_tag ?? '');
    setCrewLocation(crew.crew_location ?? '');
    setCrewType(crew.crew_type ?? 'both');
    setDescription(crew.description ?? '');
    setLogoFile(null);
    setLogoPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setErrorMsg(null);
  }, [crew]);

  useEffect(() => {
    return () => {
      if (logoPreviewUrl) URL.revokeObjectURL(logoPreviewUrl);
    };
  }, [logoPreviewUrl]);

  const handleLogoChange = (e: ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    const file = e.target.files?.[0];
    if (!file) return;

    const validation = uploadService.validateImageFile(file);
    if (!validation.valid) {
      setLogoFile(null);
      if (logoPreviewUrl) URL.revokeObjectURL(logoPreviewUrl);
      setLogoPreviewUrl(null);
      if (logoInputRef.current) logoInputRef.current.value = '';
      setErrorMsg(validation.error);
      showError('Invalid crew logo', validation.error);
      return;
    }

    if (logoPreviewUrl) URL.revokeObjectURL(logoPreviewUrl);
    setLogoFile(file);
    setLogoPreviewUrl(URL.createObjectURL(file));
  };

  const clearNewLogo = () => {
    setLogoFile(null);
    if (logoPreviewUrl) URL.revokeObjectURL(logoPreviewUrl);
    setLogoPreviewUrl(null);
    if (logoInputRef.current) logoInputRef.current.value = '';
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setErrorMsg(null);

    const parsed = crewRequestSchema.safeParse({
      crewName,
      crewTag,
      crewLocation,
      crewType,
      description,
    });

    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message ?? 'Check crew details.';
      setErrorMsg(msg);
      return;
    }

    setSaving(true);
    setUploadPercent(0);

    try {
      let nextLogoUrl: string | undefined;
      let nextLogoPublicId: string | undefined;

      if (logoFile) {
        setUploadPercent(10);
        const signed = await uploadService.fetchSignedUploadPayload();
        const uploaded = await uploadService.uploadMediaToCloudinary(
          logoFile,
          signed,
          (pct) => setUploadPercent(Math.max(10, Math.min(95, pct))),
        );
        nextLogoUrl = uploaded.secure_url;
        nextLogoPublicId = uploaded.public_id;
      }

      const updated = await crewService.updateCrewDirect({
        crewId: crew.id,
        crewName: parsed.data.crewName,
        crewTag: parsed.data.crewTag,
        crewLocation: parsed.data.crewLocation,
        crewType: parsed.data.crewType,
        description: parsed.data.description,
        logoUrl: nextLogoUrl,
        logoPublicId: nextLogoPublicId,
      });

      onSaved({
        ...crew,
        ...updated,
      });
      showSuccess('Crew updated', `"${updated.crew_name}" saved.`);
      onClose();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Could not update crew details.';
      setErrorMsg(msg);
      showError('Crew update failed', msg);
    } finally {
      setSaving(false);
    }
  };

  const existingLogoSrc = isSafeHttpUrl(crew.logo_url) ? crew.logo_url! : null;
  const displayedLogo = logoPreviewUrl ?? existingLogoSrc;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="direct-edit-crew-title"
    >
      <div className="max-h-[90dvh] w-full overflow-y-auto rounded-t-3xl border border-[#C9B086]/45 bg-white p-4 shadow-2xl sm:max-w-lg sm:rounded-2xl sm:p-5 dark:bg-[var(--aftloz-surface)]">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#C9B086]/15 text-[#C9B086]">
              <Crown className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="direct-edit-crew-title"
                className="font-display text-lg font-extrabold text-zinc-900 dark:text-white"
              >
                Edit Crew
              </h2>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Owner direct update for {crew.crew_name}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close modal"
            className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label
                htmlFor="direct-crew-name"
                className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
              >
                Crew Name <span className="text-[#B87A70]">*</span>
              </label>
              <input
                id="direct-crew-name"
                type="text"
                maxLength={80}
                required
                disabled={saving}
                value={crewName}
                onChange={(e) => setCrewName(e.target.value)}
                className="mt-1 min-h-[40px] w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-900 focus:border-[var(--aftloz-accent)] focus:outline-none dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-zinc-100"
              />
            </div>

            <div>
              <label
                htmlFor="direct-crew-tag"
                className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
              >
                Tag <span className="font-normal text-zinc-400">(2-5)</span>
              </label>
              <input
                id="direct-crew-tag"
                type="text"
                maxLength={5}
                disabled={saving}
                value={crewTag}
                onChange={(e) =>
                  setCrewTag(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                }
                placeholder="AFT"
                className="mt-1 min-h-[40px] w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 font-mono text-sm uppercase tracking-wider text-zinc-900 focus:border-[var(--aftloz-accent)] focus:outline-none dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-zinc-100"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="direct-crew-location"
              className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
            >
              Location{' '}
              <span className="font-normal text-zinc-400">(Optional)</span>
            </label>
            <input
              id="direct-crew-location"
              type="text"
              maxLength={80}
              disabled={saving}
              value={crewLocation}
              onChange={(e) => setCrewLocation(e.target.value)}
              placeholder="City or area"
              className="mt-1 min-h-[40px] w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-sm text-zinc-900 focus:border-[var(--aftloz-accent)] focus:outline-none dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-zinc-100"
            />
          </div>

          <div>
            <span className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              Crew Type <span className="text-[#B87A70]">*</span>
            </span>
            <div
              role="radiogroup"
              aria-label="Crew Type"
              className="mt-1.5 grid grid-cols-3 gap-2"
            >
              {CREW_TYPE_OPTIONS.map((opt) => {
                const selected = crewType === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    disabled={saving}
                    onClick={() => setCrewType(opt.value)}
                    className={`min-h-[42px] rounded-xl border px-2.5 text-xs font-bold transition-colors ${
                      selected
                        ? 'border-[var(--aftloz-accent)] bg-[var(--aftloz-accent-soft)] text-[var(--aftloz-accent)]'
                        : 'border-zinc-200 bg-zinc-50 text-zinc-600 hover:border-zinc-300 dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-zinc-400'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label
              htmlFor="direct-crew-description"
              className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
            >
              Description
            </label>
            <textarea
              id="direct-crew-description"
              rows={3}
              maxLength={500}
              disabled={saving}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-900 focus:border-[var(--aftloz-accent)] focus:outline-none dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-zinc-100"
            />
          </div>

          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                Crew Logo
              </span>
              {logoFile ? (
                <button
                  type="button"
                  onClick={clearNewLogo}
                  className="text-[11px] font-semibold text-zinc-500 hover:text-[#B87A70]"
                >
                  Revert logo
                </button>
              ) : null}
            </div>

            <input
              ref={logoInputRef}
              id="direct-crew-logo-input"
              type="file"
              accept=".jpg,.jpeg,.png,.webp,.gif,image/*"
              disabled={saving}
              onChange={handleLogoChange}
              className="sr-only"
            />
            <label
              htmlFor="direct-crew-logo-input"
              className="mt-1.5 flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-zinc-300 bg-zinc-50 p-3 transition-colors hover:border-[var(--aftloz-accent-border)] dark:border-zinc-700 dark:bg-[var(--aftloz-bg)]"
            >
              {displayedLogo ? (
                <img
                  src={displayedLogo}
                  alt={`${crew.crew_name} logo`}
                  className="h-12 w-12 shrink-0 rounded-xl border border-zinc-200 object-cover dark:border-zinc-700"
                />
              ) : (
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-zinc-200 text-zinc-500 dark:bg-zinc-800">
                  <ImageIcon className="h-5 w-5" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold text-zinc-900 dark:text-white">
                  {logoFile ? logoFile.name : 'Replace crew logo (optional)'}
                </p>
                <p className="text-[11px] text-zinc-500">
                  {logoFile
                    ? formatFileSize(logoFile.size)
                    : '.jpg, .png, .webp, .gif · Max 8 MB'}
                </p>
              </div>
              <span className="text-xs font-semibold text-[var(--aftloz-accent)]">
                Choose
              </span>
            </label>
          </div>

          {errorMsg ? (
            <p
              role="alert"
              className="rounded-xl border border-[#B87A70]/55 bg-[#B87A70]/15 px-3.5 py-2.5 text-xs font-semibold text-[#8C5249] dark:text-[#D19E95]"
            >
              {errorMsg}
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
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#C9B086] px-5 text-xs font-extrabold text-[#05080d] hover:brightness-110 disabled:opacity-50"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              <span>
                {saving
                  ? logoFile && uploadPercent > 0
                    ? `Saving (${uploadPercent}%)...`
                    : 'Saving...'
                  : 'Save Crew'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
