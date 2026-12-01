import {Check, FileAudio, Upload, X} from 'lucide-react';
import {useRef, useState, type ChangeEvent, type FormEvent} from 'react';
import {useToast} from '../context/ToastContext';
import {formatAudioTime, formatFileSize} from '../lib/formatters';
import {trackFormSchema} from '../lib/validation';
import {tradezService} from '../services/tradezService';
import {uploadService} from '../services/uploadService';

interface DropTrackModalProps {
  isOpen: boolean;
  userId: string;
  onClose: () => void;
  onTrackCreated: () => Promise<void>;
}

export function DropTrackModal({
  isOpen,
  userId,
  onClose,
  onTrackCreated,
}: DropTrackModalProps) {
  const {showError, showSuccess} = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [detectedDuration, setDetectedDuration] = useState<number | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadStage, setUploadStage] = useState('');

  if (!isOpen) return null;

  const resetForm = () => {
    setTitle('');
    setDescription('');
    setRightsConfirmed(false);
    setSelectedFile(null);
    setDetectedDuration(null);
    setFormError(null);
    setUploadProgress(0);
    setUploadStage('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleClose = () => {
    if (isUploading) return;
    resetForm();
    onClose();
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    setFormError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    const validation = uploadService.validateFile(file);
    if (!validation.valid) {
      setSelectedFile(null);
      setDetectedDuration(null);
      setFormError(validation.error);
      showError('Invalid audio file', validation.error);
      return;
    }

    setSelectedFile(file);
    const duration = await uploadService.extractDurationSeconds(file);
    setDetectedDuration(duration);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!selectedFile) {
      const msg = 'Select an audio file (.mp3, .m4a, .aac, .ogg, or .wav).';
      setFormError(msg);
      showError('Audio file required', msg);
      return;
    }

    const fileValidation = uploadService.validateFile(selectedFile);
    if (!fileValidation.valid) {
      setFormError(fileValidation.error);
      showError('Invalid audio file', fileValidation.error);
      return;
    }

    const parsedForm = trackFormSchema.safeParse({
      title,
      description,
      rightsConfirmed,
    });

    if (!parsedForm.success) {
      const msg = parsedForm.error.issues[0]?.message ?? 'Please check the form fields.';
      setFormError(msg);
      showError('Check your track details', msg);
      return;
    }

    setIsUploading(true);
    setUploadProgress(5);
    setUploadStage('Requesting upload signature...');

    try {
      const signed = await uploadService.fetchSignedUploadPayload();
      setUploadStage('Uploading audio...');

      const cloudinaryResult = await uploadService.uploadAudioToCloudinary(
        selectedFile,
        signed,
        (percent) => {
          setUploadProgress(Math.max(8, Math.min(95, percent)));
          setUploadStage(`Uploading audio... ${percent}%`);
        },
      );

      setUploadProgress(97);
      setUploadStage('Publishing track to Tradez...');

      const finalDuration =
        typeof cloudinaryResult.duration === 'number' &&
        Number.isFinite(cloudinaryResult.duration)
          ? Math.round(cloudinaryResult.duration * 10) / 10
          : detectedDuration;

      await tradezService.createTrack({
        userId,
        title: parsedForm.data.title,
        description: parsedForm.data.description,
        audioUrl: cloudinaryResult.secure_url,
        cloudinaryPublicId: cloudinaryResult.public_id,
        durationSeconds: finalDuration,
        fileSizeBytes: cloudinaryResult.bytes ?? selectedFile.size,
      });

      setUploadProgress(100);
      showSuccess('Track dropped', `"${parsedForm.data.title}" is now live on Tradez.`);
      await onTrackCreated();
      resetForm();
      onClose();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to upload track.';
      setFormError(message);
      showError('Upload failed', message);
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drop-track-title"
    >
      <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl border border-zinc-200 bg-white p-5 shadow-2xl sm:max-w-lg sm:rounded-2xl sm:p-6 dark:border-zinc-800 dark:bg-[#14181F]">
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-zinc-300 sm:hidden dark:bg-zinc-700" />

        <div className="flex items-center justify-between gap-4">
          <div>
            <h2
              id="drop-track-title"
              className="font-display text-xl font-bold tracking-tight text-zinc-900 dark:text-white"
            >
              Drop a Track
            </h2>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              Share your siren cut, horn test, or mix with the AFTLOZ crew.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={isUploading}
            aria-label="Close modal"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-40 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="track-title"
              className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
            >
              Track title <span className="text-rose-500">*</span>
            </label>
            <input
              id="track-title"
              type="text"
              maxLength={80}
              required
              disabled={isUploading}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Otara Dual-Horn Bass Cut"
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-teal-500 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-[#0B0D10] dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:bg-[#0B0D10]"
            />
            <p className="mt-1 text-right font-mono text-[11px] tabular-nums text-zinc-400">
              {title.length}/80
            </p>
          </div>

          <div>
            <label
              htmlFor="track-description"
              className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
            >
              Rig / trade note (optional)
            </label>
            <textarea
              id="track-description"
              rows={3}
              maxLength={400}
              disabled={isUploading}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Horn drivers, amp setup, BPM, or what you're looking to trade..."
              className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-teal-500 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-[#0B0D10] dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:bg-[#0B0D10]"
            />
            <p className="mt-1 text-right font-mono text-[11px] tabular-nums text-zinc-400">
              {description.length}/400
            </p>
          </div>

          <div>
            <span className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              Audio file <span className="text-rose-500">*</span>
            </span>
            <input
              ref={fileInputRef}
              id="track-audio-file"
              type="file"
              accept=".mp3,.m4a,.aac,.ogg,.wav,audio/*"
              disabled={isUploading}
              onChange={handleFileChange}
              className="sr-only"
            />
            <label
              htmlFor="track-audio-file"
              className={`mt-1.5 flex min-h-[92px] cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-4 py-4 text-center transition-colors ${
                selectedFile
                  ? 'border-teal-500/60 bg-teal-500/5'
                  : 'border-zinc-300 bg-zinc-50 hover:border-teal-500/60 hover:bg-zinc-100/70 dark:border-zinc-700 dark:bg-[#0B0D10] dark:hover:border-teal-500/60 dark:hover:bg-zinc-900'
              } ${isUploading ? 'pointer-events-none opacity-60' : ''}`}
            >
              {selectedFile ? (
                <div className="flex w-full items-center gap-3 text-left">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-500/15 text-teal-600 dark:text-teal-400">
                    <FileAudio className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      {selectedFile.name}
                    </p>
                    <p className="mt-0.5 font-mono text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                      {formatFileSize(selectedFile.size)}
                      {detectedDuration ? ` · ${formatAudioTime(detectedDuration)}` : ''}
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-teal-600 dark:text-teal-400">
                    Change
                  </span>
                </div>
              ) : (
                <>
                  <Upload className="h-5 w-5 text-zinc-400" aria-hidden="true" />
                  <span className="mt-2 text-sm font-medium text-zinc-800 dark:text-zinc-200">
                    Tap to choose audio file
                  </span>
                  <span className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                    .mp3, .m4a, .aac, .ogg, .wav · Max 35 MB
                  </span>
                </>
              )}
            </label>
          </div>

          <label className="flex min-h-[44px] cursor-pointer items-start gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-[#0B0D10]">
            <span className="relative mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center">
              <input
                type="checkbox"
                checked={rightsConfirmed}
                disabled={isUploading}
                onChange={(e) => setRightsConfirmed(e.target.checked)}
                className="peer sr-only"
              />
              <span className="flex h-5 w-5 items-center justify-center rounded-md border border-zinc-300 bg-white transition-colors peer-checked:border-teal-500 peer-checked:bg-teal-500 dark:border-zinc-700 dark:bg-zinc-900">
                {rightsConfirmed ? (
                  <Check className="h-3.5 w-3.5 text-zinc-950" strokeWidth={3} />
                ) : null}
              </span>
            </span>
            <span className="text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
              I confirm that I created this audio or hold rights to share and trade it
              with the AFTLOZ community.
            </span>
          </label>

          {isUploading ? (
            <div className="rounded-xl border border-teal-500/30 bg-teal-500/5 p-3.5">
              <div className="flex items-center justify-between text-xs font-medium text-zinc-800 dark:text-zinc-200">
                <span>{uploadStage}</span>
                <span className="font-mono tabular-nums">{uploadProgress}%</span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                <div
                  className="h-full bg-teal-500 transition-[width] duration-150"
                  style={{width: `${uploadProgress}%`}}
                />
              </div>
            </div>
          ) : null}

          {formError ? (
            <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-600 dark:text-rose-300">
              {formError}
            </p>
          ) : null}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={handleClose}
              disabled={isUploading}
              className="min-h-[44px] rounded-xl px-4 text-sm font-medium text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-40 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isUploading}
              className="min-h-[44px] rounded-xl bg-teal-500 px-5 text-sm font-bold text-zinc-950 transition-colors hover:bg-teal-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isUploading ? 'Uploading...' : 'Publish Track'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
