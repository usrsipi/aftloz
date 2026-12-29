import {Image as ImageIcon, Loader2, Pencil, X} from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import {useToast} from '../../context/ToastContext';
import {formatFileSize} from '../../lib/formatters';
import {crewEditRequestSchema, isSafeHttpUrl} from '../../lib/validation';
import {crewService} from '../../services/crewService';
import {uploadService} from '../../services/uploadService';
import type {
  AuthProviderType,
  CrewEditField,
  CrewEditRequestRecord,
  CrewRequestRecord,
  CrewType,
} from '../../types/database';

interface CrewEditRequestModalProps {
  crew: CrewRequestRecord;
  userId: string;
  provider: AuthProviderType;
  onClose: () => void;
  onSubmitted: (record: CrewEditRequestRecord) => void;
}

const EDIT_FIELD_OPTIONS: ReadonlyArray<{value: CrewEditField; label: string}> = [
  {value: 'crew_name', label: 'Crew Name'},
  {value: 'crew_tag', label: 'Crew Tag'},
  {value: 'crew_logo', label: 'Crew Logo'},
  {value: 'crew_type', label: 'Crew Type'},
  {value: 'crew_location', label: 'Location'},
  {value: 'description', label: 'Bio'},
  {value: 'other', label: 'Other'},
];

const CREW_TYPE_OPTIONS: ReadonlyArray<{value: CrewType; label: string}> = [
  {value: 'bass', label: 'Bass Crew'},
  {value: 'siren', label: 'Siren Crew'},
  {value: 'both', label: 'Bass / Siren Crew'},
];

export function CrewEditRequestModal({
  crew,
  userId,
  provider,
  onClose,
  onSubmitted,
}: CrewEditRequestModalProps) {
  const {showError, showSuccess} = useToast();

  const [editField, setEditField] = useState<CrewEditField>('crew_name');
  const [proposedValue, setProposedValue] = useState(crew.crew_name);
  const [proposedCrewType, setProposedCrewType] = useState<CrewType>(
    crew.crew_type ?? 'both',
  );
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreviewUrl, setLogoPreviewUrl] = useState<string | null>(null);
  const [reasonNote, setReasonNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [formError, setFormError] = useState<string | null>(null);

  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const currentLogoSrc = isSafeHttpUrl(crew.logo_url) ? crew.logo_url! : null;

  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [onClose, submitting]);

  useEffect(() => {
    return () => {
      if (logoPreviewUrl) URL.revokeObjectURL(logoPreviewUrl);
    };
  }, [logoPreviewUrl]);

  const handleFieldChange = (field: CrewEditField) => {
    setEditField(field);
    setFormError(null);
    if (field === 'crew_name') {
      setProposedValue(crew.crew_name);
    } else if (field === 'crew_tag') {
      setProposedValue(crew.crew_tag ?? '');
    } else if (field === 'crew_location') {
      setProposedValue(crew.crew_location ?? '');
    } else if (field === 'description') {
      setProposedValue(crew.description ?? '');
    } else if (field === 'crew_type') {
      setProposedCrewType(crew.crew_type ?? 'both');
      setProposedValue(crew.crew_type ?? 'both');
    } else {
      setProposedValue('');
    }
  };

  const handleLogoChange = (e: ChangeEvent<HTMLInputElement>) => {
    setFormError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    const validation = uploadService.validateImageFile(file);
    if (!validation.valid) {
      setLogoFile(null);
      if (logoPreviewUrl) URL.revokeObjectURL(logoPreviewUrl);
      setLogoPreviewUrl(null);
      if (logoInputRef.current) logoInputRef.current.value = '';
      setFormError(validation.error);
      return;
    }

    if (logoPreviewUrl) URL.revokeObjectURL(logoPreviewUrl);
    setLogoFile(file);
    setLogoPreviewUrl(URL.createObjectURL(file));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setFormError(null);

    const effectiveProposedValue =
      editField === 'crew_type'
        ? proposedCrewType
        : editField === 'crew_logo'
          ? 'Updated Crew Logo'
          : proposedValue.trim();

    const parsed = crewEditRequestSchema.safeParse({
      editField,
      proposedValue: effectiveProposedValue,
      reasonNote,
    });

    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message ?? 'Check your edit details.';
      setFormError(msg);
      return;
    }

    if (editField === 'crew_logo' && !logoFile) {
      setFormError('Upload a new Crew Logo image.');
      return;
    }

    if (editField !== 'crew_logo' && !parsed.data.proposedValue) {
      setFormError('Enter the proposed change.');
      return;
    }

    setSubmitting(true);
    setUploadPercent(10);

    try {
      let proposedLogoUrl: string | null = null;
      let proposedLogoPublicId: string | null = null;

      if (editField === 'crew_logo' && logoFile) {
        const signed = await uploadService.fetchSignedUploadPayload();
        setUploadPercent(25);
        const uploaded = await uploadService.uploadMediaToCloudinary(
          logoFile,
          signed,
          (pct) => {
            setUploadPercent(Math.max(25, Math.min(90, Math.round(25 + pct * 0.65))));
          },
        );
        proposedLogoUrl = uploaded.secure_url;
        proposedLogoPublicId = uploaded.public_id;
      }

      setUploadPercent(95);
      const record = await crewService.submitCrewEditRequest({
        crewId: crew.id,
        crewName: crew.crew_name,
        userId,
        provider,
        editField,
        proposedValue: parsed.data.proposedValue,
        proposedLogoUrl,
        proposedLogoPublicId,
        reasonNote: parsed.data.reasonNote,
      });

      showSuccess(
        'Edit request sent',
        `Your edit request for "${crew.crew_name}" has been submitted for review.`,
      );
      onSubmitted(record);
      onClose();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Could not submit edit request.';
      setFormError(msg);
      showError('Edit request failed', msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="crew-edit-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-4 shadow-2xl sm:p-5 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            {currentLogoSrc ? (
              <img
                src={currentLogoSrc}
                alt={`${crew.crew_name} logo`}
                className="h-11 w-11 shrink-0 rounded-xl border border-zinc-200 object-cover dark:border-zinc-700"
              />
            ) : null}
            <div>
              <h2
                id="crew-edit-modal-title"
                className="font-display text-lg font-extrabold text-zinc-900 dark:text-white"
              >
                Request Crew Edit
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {crew.crew_name}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close modal"
            className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-50 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div>
            <span className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              What needs editing? <span className="text-[#B87A70]">*</span>
            </span>
            <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {EDIT_FIELD_OPTIONS.map((opt) => {
                const selected = editField === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={submitting}
                    onClick={() => handleFieldChange(opt.value)}
                    className={`min-h-[40px] rounded-xl border px-3 text-xs font-bold transition-colors ${
                      selected
                        ? 'border-[var(--aftloz-accent)] bg-[var(--aftloz-accent-soft)] text-[var(--aftloz-accent)]'
                        : 'border-zinc-200 bg-zinc-50 text-zinc-600 hover:border-zinc-300 dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-zinc-400 dark:hover:border-zinc-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {editField === 'crew_logo' ? (
            <div>
              <span className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                New Crew Logo <span className="text-[#B87A70]">*</span>
              </span>
              <input
                ref={logoInputRef}
                id="crew-edit-logo-input"
                type="file"
                accept=".jpg,.jpeg,.png,.webp,.gif,image/*"
                disabled={submitting}
                onChange={handleLogoChange}
                className="sr-only"
              />
              <label
                htmlFor="crew-edit-logo-input"
                className={`mt-1.5 flex min-h-[112px] cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed p-3 text-center transition-colors ${
                  logoFile
                    ? 'border-[var(--aftloz-accent-border)] bg-[var(--aftloz-accent-soft)]'
                    : 'border-zinc-300 bg-zinc-50 hover:border-[var(--aftloz-accent-border)] dark:border-zinc-700 dark:bg-[var(--aftloz-bg)]'
                } ${submitting ? 'pointer-events-none opacity-60' : ''}`}
              >
                {logoFile && logoPreviewUrl ? (
                  <div className="flex w-full items-center gap-3 text-left">
                    <img
                      src={logoPreviewUrl}
                      alt="Proposed crew logo"
                      className="h-14 w-14 shrink-0 rounded-xl border border-zinc-200 object-cover dark:border-zinc-700"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-zinc-900 dark:text-white">
                        {logoFile.name}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] text-zinc-500">
                        {formatFileSize(logoFile.size)}
                      </p>
                    </div>
                    <span className="text-xs font-semibold text-[var(--aftloz-accent)]">
                      Change
                    </span>
                  </div>
                ) : (
                  <>
                    <ImageIcon className="h-5 w-5 text-zinc-400" aria-hidden="true" />
                    <span className="mt-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                      Upload new Crew Logo
                    </span>
                    <span className="mt-0.5 text-[11px] text-zinc-500">
                      .jpg, .png, .webp, .gif · Max 8 MB
                    </span>
                  </>
                )}
              </label>
            </div>
          ) : editField === 'crew_type' ? (
            <div>
              <span className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                New Crew Type <span className="text-[#B87A70]">*</span>
              </span>
              <div className="mt-1.5 grid grid-cols-3 gap-2">
                {CREW_TYPE_OPTIONS.map((opt) => {
                  const selected = proposedCrewType === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={submitting}
                      onClick={() => setProposedCrewType(opt.value)}
                      className={`min-h-[42px] rounded-xl border px-2 text-xs font-bold transition-colors ${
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
          ) : (
            <div>
              <label
                htmlFor="crew-edit-proposed-value"
                className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
              >
                {editField === 'other' ? 'Proposed Change' : 'New Value'}{' '}
                <span className="text-[#B87A70]">*</span>
              </label>
              {editField === 'description' || editField === 'other' ? (
                <textarea
                  id="crew-edit-proposed-value"
                  rows={3}
                  maxLength={500}
                  required
                  disabled={submitting}
                  value={proposedValue}
                  onChange={(e) => setProposedValue(e.target.value)}
                  placeholder={
                    editField === 'description'
                      ? 'Updated crew bio'
                      : 'Describe the change you want made'
                  }
                  className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[var(--aftloz-accent)] focus:outline-none disabled:opacity-60 dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-zinc-100 dark:placeholder:text-[#a1a1aa]"
                />
              ) : (
                <input
                  id="crew-edit-proposed-value"
                  type="text"
                  maxLength={editField === 'crew_tag' ? 5 : 80}
                  required
                  disabled={submitting}
                  value={proposedValue}
                  onChange={(e) =>
                    setProposedValue(
                      editField === 'crew_tag'
                        ? e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '')
                        : e.target.value,
                    )
                  }
                  placeholder={
                    editField === 'crew_name'
                      ? 'Updated crew name'
                      : editField === 'crew_tag'
                        ? '2-5 uppercase chars (e.g. AFT)'
                        : 'Updated location'
                  }
                  className={`mt-1.5 min-h-[42px] w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[var(--aftloz-accent)] focus:outline-none disabled:opacity-60 dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-zinc-100 dark:placeholder:text-[#a1a1aa] ${
                    editField === 'crew_tag' ? 'font-mono uppercase tracking-wider' : ''
                  }`}
                />
              )}
            </div>
          )}

          <div>
            <label
              htmlFor="crew-edit-reason-note"
              className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
            >
              Why does this need editing? <span className="text-[#B87A70]">*</span>
            </label>
            <textarea
              id="crew-edit-reason-note"
              rows={3}
              maxLength={500}
              required
              disabled={submitting}
              value={reasonNote}
              onChange={(e) => setReasonNote(e.target.value)}
              placeholder="Explain why this detail should be updated..."
              className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[var(--aftloz-accent)] focus:outline-none disabled:opacity-60 dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-zinc-100 dark:placeholder:text-[#a1a1aa]"
            />
            <p className="mt-1 text-right font-mono text-[11px] tabular-nums text-zinc-400">
              {reasonNote.length}/500
            </p>
          </div>

          {formError ? (
            <p
              role="alert"
              className="rounded-xl border border-[#B87A70]/55 bg-[#B87A70]/15 px-3.5 py-2.5 text-xs font-semibold text-[#8C5249] dark:text-[#D19E95]"
            >
              {formError}
            </p>
          ) : null}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="min-h-[42px] rounded-xl border border-zinc-200 px-4 text-xs font-semibold text-zinc-600 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[var(--aftloz-accent)] px-5 text-xs font-extrabold text-[var(--aftloz-accent-contrast)] hover:brightness-110 disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Sending... {uploadPercent}%</span>
                </>
              ) : (
                <>
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Submit Edit Request</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
