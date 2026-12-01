import {
  AlertCircle,
  Check,
  Clock,
  Copy,
  FileAudio,
  FileVideo,
  Info,
  Loader2,
  Tag,
  Upload,
  X,
} from 'lucide-react';
import {useEffect, useRef, useState, type ChangeEvent, type FormEvent} from 'react';
import {useToast} from '../../context/ToastContext';
import {formatAudioTime, formatFileSize} from '../../lib/formatters';
import {
  MAX_AUDIO_DURATION_SECONDS,
  MAX_VIDEO_DURATION_SECONDS,
  genreNameSchema,
  trackFormSchema,
} from '../../lib/validation';
import {genreService} from '../../services/genreService';
import {tradezService} from '../../services/tradezService';
import {uploadService} from '../../services/uploadService';
import {
  UNDETERMINED_GENRE,
  type AuthProviderType,
  type CooldownStatus,
  type MediaType,
  type Track,
} from '../../types/database';
import {SiteLimitsBanner} from '../layout/SiteLimitsBanner';

interface DropMediaModalProps {
  isOpen: boolean;
  userId: string;
  provider: AuthProviderType;
  isOwner?: boolean;
  approvedGenres: string[];
  defaultMediaType?: MediaType;
  onClose: () => void;
  onTrackCreated: (createdTrack: Track) => Promise<void> | void;
}

type DiagnosticStep = 'checking' | 'auth' | 'signing' | 'uploading' | 'saving';

const STEP_ORDER: DiagnosticStep[] = [
  'checking',
  'auth',
  'signing',
  'uploading',
  'saving',
];

function formatCooldown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return mins > 0 ? `${mins}m ${secs.toString().padStart(2, '0')}s` : `${secs}s`;
}

function getStepLabel(step: DiagnosticStep, uploadPercent: number): string {
  switch (step) {
    case 'checking':
      return '1. File Check';
    case 'auth':
      return '2. Auth Token';
    case 'signing':
      return '3. Edge Signature';
    case 'uploading':
      return `4. Cloudinary (${uploadPercent}%)`;
    case 'saving':
      return '5. Database Save';
  }
}

export function DropMediaModal({
  isOpen,
  userId,
  provider,
  isOwner = false,
  approvedGenres,
  defaultMediaType = 'audio',
  onClose,
  onTrackCreated,
}: DropMediaModalProps) {
  const {showError, showSuccess, upsertProgressToast, dismissToast} = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const progressToastIdRef = useRef<string | null>(null);

  const [mediaType, setMediaType] = useState<MediaType>(defaultMediaType);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [genreChoice, setGenreChoice] = useState<string>(UNDETERMINED_GENRE);
  const [customGenre, setCustomGenre] = useState('');
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string | null>(null);
  const [detectedDuration, setDetectedDuration] = useState<number | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [copiedError, setCopiedError] = useState(false);
  const [cooldown, setCooldown] = useState<CooldownStatus>({
    isBlocked: false,
    remainingSeconds: 0,
    retryAtIso: null,
    reason: null,
  });
  const [showLimitsInfo, setShowLimitsInfo] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [activeStep, setActiveStep] = useState<DiagnosticStep | null>(null);
  const [failedStep, setFailedStep] = useState<DiagnosticStep | null>(null);

  useEffect(() => {
    if (isOpen) {
      setMediaType(defaultMediaType);
      void tradezService
        .checkUploadCooldown(userId, provider)
        .then(setCooldown)
        .catch(() => undefined);
    }
  }, [isOpen, defaultMediaType, userId, provider]);

  useEffect(() => {
    if (!isOpen || !cooldown.isBlocked || cooldown.remainingSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) =>
        !prev.isBlocked || prev.remainingSeconds <= 1
          ? {isBlocked: false, remainingSeconds: 0, retryAtIso: null, reason: null}
          : {...prev, remainingSeconds: prev.remainingSeconds - 1},
      );
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isOpen, cooldown.isBlocked, cooldown.remainingSeconds]);

  useEffect(() => {
    return () => {
      if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
    };
  }, [videoPreviewUrl]);

  if (!isOpen) return null;

  const clearSelectedFile = () => {
    setSelectedFile(null);
    setDetectedDuration(null);
    if (videoPreviewUrl) {
      URL.revokeObjectURL(videoPreviewUrl);
      setVideoPreviewUrl(null);
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const resetForm = () => {
    setTitle('');
    setDescription('');
    setGenreChoice(UNDETERMINED_GENRE);
    setCustomGenre('');
    setRightsConfirmed(false);
    clearSelectedFile();
    setFormError(null);
    setCopiedError(false);
    setUploadProgress(0);
    setActiveStep(null);
    setFailedStep(null);
    setShowLimitsInfo(false);
  };

  const handleClose = () => {
    if (isUploading) return;
    resetForm();
    onClose();
  };

  const handleMediaTypeChange = (nextType: MediaType) => {
    if (isUploading || nextType === mediaType) return;
    setMediaType(nextType);
    setFormError(null);
    setFailedStep(null);
    clearSelectedFile();
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    setFormError(null);
    setFailedStep(null);
    setCopiedError(false);
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const validation =
        mediaType === 'video'
          ? uploadService.validateVideoFile(file)
          : uploadService.validateAudioFile(file);

      if (!validation.valid) {
        clearSelectedFile();
        setFormError(validation.error);
        setFailedStep('checking');
        showError(
          mediaType === 'video' ? 'Invalid video file' : 'Invalid audio file',
          validation.error,
        );
        return;
      }

      if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
      setSelectedFile(file);
      setVideoPreviewUrl(mediaType === 'video' ? URL.createObjectURL(file) : null);

      // Non-blocking duration check with automatic 2s timeout fallback
      try {
        const dur = await uploadService.extractDurationSeconds(file, mediaType);
        if (dur !== null) {
          const maxSecs =
            mediaType === 'video'
              ? MAX_VIDEO_DURATION_SECONDS
              : MAX_AUDIO_DURATION_SECONDS;
          if (dur > maxSecs) {
            clearSelectedFile();
            const capMsg =
              mediaType === 'video'
                ? `Video is ${formatAudioTime(dur)}. Video Demos max length is 1:00.`
                : `Audio is ${formatAudioTime(dur)}. Audio Demos max length is 10:00.`;
            setFormError(capMsg);
            setFailedStep('checking');
            showError('Duration limit exceeded', capMsg);
            return;
          }
        }
        setDetectedDuration(dur);
      } catch {
        setDetectedDuration(null);
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Could not read selected file.';
      setFormError(msg);
      setFailedStep('checking');
      showError('File selection error', msg);
    }
  };

  const handleCopyError = async () => {
    if (!formError) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(formError);
      } else {
        const helper = document.createElement('textarea');
        helper.value = formError;
        helper.style.position = 'fixed';
        helper.style.opacity = '0';
        document.body.appendChild(helper);
        helper.select();
        document.execCommand('copy');
        document.body.removeChild(helper);
      }
      setCopiedError(true);
      window.setTimeout(() => setCopiedError(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isUploading) return;
    setFormError(null);
    setFailedStep(null);
    setCopiedError(false);

    let currentStep: DiagnosticStep = 'checking';

    try {
      // Step 1: File Check & Form Validation
      setActiveStep('checking');
      if (!selectedFile) {
        const msg =
          mediaType === 'video'
            ? 'Select a video file (.mp4, .mov, .webm, or .m4v).'
            : 'Select an audio file (.mp3, .m4a, .wav, .aac, .ogg, .flac, or .opus).';
        setFormError(`[1. File Check] ${msg}`);
        setFailedStep('checking');
        showError('File required', msg);
        return;
      }

      const fileValidation =
        mediaType === 'video'
          ? uploadService.validateVideoFile(selectedFile)
          : uploadService.validateAudioFile(selectedFile);
      if (!fileValidation.valid) {
        setFormError(`[1. File Check] ${fileValidation.error}`);
        setFailedStep('checking');
        showError('Invalid file', fileValidation.error);
        return;
      }

      await uploadService.verifyFileReadable(selectedFile);

      let resolvedGenre = genreChoice;
      let pendingGenreRequest: string | null = null;

      if (genreChoice === '__other__') {
        const parsedCustom = genreNameSchema.safeParse(customGenre);
        if (!parsedCustom.success) {
          const msg =
            parsedCustom.error.issues[0]?.message ?? 'Enter a valid genre name.';
          setFormError(`[1. File Check] ${msg}`);
          setFailedStep('checking');
          showError('Invalid genre', msg);
          return;
        }
        if (isOwner) {
          resolvedGenre = parsedCustom.data;
        } else {
          resolvedGenre = UNDETERMINED_GENRE;
          pendingGenreRequest = parsedCustom.data;
        }
      }

      const parsedForm = trackFormSchema.safeParse({
        title,
        description,
        genre: resolvedGenre,
        mediaType,
        rightsConfirmed,
      });
      if (!parsedForm.success) {
        const msg =
          parsedForm.error.issues[0]?.message ?? 'Please check the form fields.';
        setFormError(`[1. File Check] ${msg}`);
        setFailedStep('checking');
        showError('Check your demo details', msg);
        return;
      }

      if (detectedDuration !== null) {
        const maxSecs =
          mediaType === 'video'
            ? MAX_VIDEO_DURATION_SECONDS
            : MAX_AUDIO_DURATION_SECONDS;
        if (detectedDuration > maxSecs) {
          const capMsg =
            mediaType === 'video'
              ? `Video is ${formatAudioTime(detectedDuration)}. Max duration is 1:00.`
              : `Audio is ${formatAudioTime(detectedDuration)}. Max duration is 10:00.`;
          setFormError(`[1. File Check] ${capMsg}`);
          setFailedStep('checking');
          showError('Duration limit exceeded', capMsg);
          return;
        }
      }

      setIsUploading(true);
      setUploadProgress(5);
      progressToastIdRef.current = upsertProgressToast(
        null,
        '1. Checking file...',
        parsedForm.data.title,
        5,
      );

      const freshCooldown = await tradezService.checkUploadCooldown(
        userId,
        provider,
      );
      if (freshCooldown.isBlocked) {
        setCooldown(freshCooldown);
        const msg = `Cooldown: posted 3 times in 5m — ready in ${formatCooldown(
          freshCooldown.remainingSeconds,
        )}.`;
        setFormError(`[1. File Check] ${msg}`);
        setFailedStep('checking');
        showError('Upload cooldown active', msg);
        return;
      }

      // Step 2: Auth Token Verification / Refresh
      currentStep = 'auth';
      setActiveStep('auth');
      setUploadProgress(10);
      progressToastIdRef.current = upsertProgressToast(
        progressToastIdRef.current,
        '2. Verifying session...',
        parsedForm.data.title,
        10,
      );
      await uploadService.ensureFreshAuthToken();

      // Step 3: Edge Function Upload Signature
      currentStep = 'signing';
      setActiveStep('signing');
      setUploadProgress(16);
      progressToastIdRef.current = upsertProgressToast(
        progressToastIdRef.current,
        '3. Fetching upload signature...',
        parsedForm.data.title,
        16,
      );
      const signed = await uploadService.fetchSignedUploadPayload();

      // Step 4: Direct Upload to Cloudinary
      currentStep = 'uploading';
      setActiveStep('uploading');
      setUploadProgress(20);
      progressToastIdRef.current = upsertProgressToast(
        progressToastIdRef.current,
        '4. Uploading to Cloudinary...',
        parsedForm.data.title,
        20,
      );

      const cloudinaryResult = await uploadService.uploadMediaToCloudinary(
        selectedFile,
        signed,
        (percent) => {
          const clamped = Math.max(20, Math.min(94, Math.round(20 + (percent * 74) / 100)));
          setUploadProgress(clamped);
          progressToastIdRef.current = upsertProgressToast(
            progressToastIdRef.current,
            `4. Uploading (${percent}%)...`,
            parsedForm.data.title,
            clamped,
          );
        },
      );

      // Step 5: Database Save
      currentStep = 'saving';
      setActiveStep('saving');
      setUploadProgress(97);
      progressToastIdRef.current = upsertProgressToast(
        progressToastIdRef.current,
        '5. Saving demo...',
        parsedForm.data.title,
        97,
      );

      const finalDuration =
        typeof cloudinaryResult.duration === 'number' &&
        Number.isFinite(cloudinaryResult.duration)
          ? Math.round(cloudinaryResult.duration * 10) / 10
          : detectedDuration;

      const createdTrack = await tradezService.createTrack({
        userId,
        provider,
        title: parsedForm.data.title,
        description: parsedForm.data.description,
        genre: parsedForm.data.genre,
        audioUrl: cloudinaryResult.secure_url,
        cloudinaryPublicId: cloudinaryResult.public_id,
        durationSeconds: finalDuration,
        fileSizeBytes: cloudinaryResult.bytes ?? selectedFile.size,
        mediaType: parsedForm.data.mediaType,
      });

      if (pendingGenreRequest) {
        await genreService
          .submitGenreRequest({
            userId,
            provider,
            requestedGenre: pendingGenreRequest,
            trackId: createdTrack.id,
            trackTitle: createdTrack.title,
            mediaType: parsedForm.data.mediaType,
          })
          .catch(() => undefined);
      }

      if (progressToastIdRef.current) {
        dismissToast(progressToastIdRef.current);
        progressToastIdRef.current = null;
      }

      setUploadProgress(100);
      showSuccess(
        mediaType === 'video' ? 'Video demo dropped' : 'Audio demo dropped',
        pendingGenreRequest
          ? `"${parsedForm.data.title}" is live! Genre "${pendingGenreRequest}" sent for review.`
          : `"${parsedForm.data.title}" is live on AFTLOZ.`,
      );
      await onTrackCreated({
        ...createdTrack,
        genre: createdTrack.genre ?? parsedForm.data.genre,
        media_type: createdTrack.media_type ?? parsedForm.data.mediaType,
      });
      resetForm();
      onClose();
    } catch (err) {
      if (progressToastIdRef.current) {
        dismissToast(progressToastIdRef.current);
        progressToastIdRef.current = null;
      }
      const rawMsg =
        err instanceof Error
          ? err.message
          : 'Network error while uploading. Please try again.';
      const fileMeta = selectedFile
        ? ` [file: ${selectedFile.name || 'unnamed'} | mime: ${selectedFile.type || 'none'} | ${selectedFile.size} bytes]`
        : '';
      const diagnosticMessage = `[${getStepLabel(currentStep, uploadProgress)}] ${rawMsg}${fileMeta}`;
      setFailedStep(currentStep);
      setFormError(diagnosticMessage);
      showError('Upload failed', rawMsg);
    } finally {
      if (progressToastIdRef.current) {
        dismissToast(progressToastIdRef.current);
        progressToastIdRef.current = null;
      }
      setIsUploading(false);
    }
  };

  const activeStepIdx = activeStep ? STEP_ORDER.indexOf(activeStep) : -1;

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drop-track-title"
    >
      <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl border border-zinc-200 bg-white p-5 shadow-2xl sm:max-w-lg sm:rounded-2xl sm:p-6 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]">
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-zinc-300 sm:hidden dark:bg-zinc-700" />

        <div className="flex items-center justify-between gap-4">
          <div>
            <h2
              id="drop-track-title"
              className="font-display text-xl font-bold tracking-tight text-zinc-900 dark:text-white"
            >
              Drop a Demo
            </h2>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              Share an Audio Demo (max 10:00) or Video Demo (max 1:00).
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setShowLimitsInfo((prev) => !prev)}
              aria-label="Toggle site limits info"
              aria-expanded={showLimitsInfo}
              className={`flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl transition-colors ${
                showLimitsInfo
                  ? 'bg-[#00F0FF]/15 text-cyan-600 dark:text-[#00F0FF]'
                  : 'text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800'
              }`}
            >
              <Info className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={handleClose}
              disabled={isUploading}
              aria-label="Close modal"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 disabled:opacity-40 dark:text-zinc-400 dark:hover:bg-zinc-800"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {showLimitsInfo ? (
          <div className="mt-3">
            <SiteLimitsBanner compact />
          </div>
        ) : null}

        {cooldown.isBlocked ? (
          <div
            role="status"
            className="mt-4 flex items-start gap-3 rounded-xl border border-[#FFB800]/45 bg-[#FFB800]/10 p-3.5 text-amber-800 dark:text-amber-200"
          >
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#FFB800]" aria-hidden="true" />
            <div className="text-xs leading-relaxed">
              <p className="font-bold">
                Cooldown: posted 3 times in 5m — ready in{' '}
                <span className="font-mono tabular-nums">
                  {formatCooldown(cooldown.remainingSeconds)}
                </span>
              </p>
            </div>
          </div>
        ) : null}

        <div className="mt-4 grid grid-cols-2 gap-1 rounded-xl bg-zinc-100 p-1 dark:bg-[var(--aftloz-bg)]">
          {(['audio', 'video'] as const).map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => handleMediaTypeChange(type)}
              disabled={isUploading}
              className={`min-h-[40px] rounded-lg px-3 text-xs font-bold transition-colors whitespace-nowrap ${
                mediaType === type
                  ? 'bg-white text-zinc-900 shadow-sm dark:bg-[#19202e] dark:text-white'
                  : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              {type === 'audio' ? 'Audio Demos' : 'Video Demos'}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="track-title"
              className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
            >
              Title <span className="text-[#FF4D5A]">*</span>
            </label>
            <input
              id="track-title"
              type="text"
              maxLength={80}
              required
              disabled={isUploading || cooldown.isBlocked}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Title"
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#00F0FF] focus:outline-none disabled:opacity-60 dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-zinc-100 dark:placeholder:text-zinc-500"
            />
            <p className="mt-1 text-right font-mono text-[11px] tabular-nums text-zinc-400">
              {title.length}/80
            </p>
          </div>

          {/* Genre Picker */}
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                <Tag className="h-3.5 w-3.5 text-[#00F0FF]" aria-hidden="true" />
                <span>Genre</span>
              </span>
              <button
                type="button"
                disabled={isUploading || cooldown.isBlocked}
                onClick={() => {
                  setGenreChoice(UNDETERMINED_GENRE);
                  setCustomGenre('');
                }}
                className={`rounded-lg px-2 py-0.5 text-[11px] font-bold transition-colors ${
                  genreChoice === UNDETERMINED_GENRE
                    ? 'bg-zinc-800 text-white dark:bg-zinc-200 dark:text-zinc-900'
                    : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
                }`}
              >
                Skip (Undetermined)
              </button>
            </div>

            <div className="mt-2 flex flex-wrap gap-1.5">
              {approvedGenres.map((genre) => {
                const selected = genreChoice === genre;
                return (
                  <button
                    key={genre}
                    type="button"
                    disabled={isUploading || cooldown.isBlocked}
                    onClick={() => setGenreChoice(genre)}
                    className={`min-h-[34px] rounded-xl border px-3 text-xs font-bold transition-colors ${
                      selected
                        ? 'border-[#00F0FF] bg-[#00F0FF]/15 text-cyan-800 dark:text-[#00F0FF]'
                        : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-300 dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-zinc-300'
                    }`}
                  >
                    {genre}
                  </button>
                );
              })}

              <button
                type="button"
                disabled={isUploading || cooldown.isBlocked}
                onClick={() => setGenreChoice('__other__')}
                className={`min-h-[34px] rounded-xl border px-3 text-xs font-bold transition-colors ${
                  genreChoice === '__other__'
                    ? 'border-[#FFB800] bg-[#FFB800]/15 text-amber-800 dark:text-[#FFB800]'
                    : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-300 dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-zinc-300'
                }`}
              >
                + Other
              </button>
            </div>

            {genreChoice === '__other__' ? (
              <div className="mt-2">
                <input
                  type="text"
                  maxLength={40}
                  disabled={isUploading || cooldown.isBlocked}
                  value={customGenre}
                  onChange={(e) => setCustomGenre(e.target.value)}
                  placeholder="Request a new genre (e.g. Island Bass)"
                  className="min-h-[42px] w-full rounded-xl border border-[#FFB800]/50 bg-zinc-50 px-3.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#FFB800] focus:outline-none dark:bg-[var(--aftloz-bg)] dark:text-zinc-100"
                />
                {!isOwner ? (
                  <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                    Your post will publish as Undetermined while the Owner reviews your new genre request.
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="track-description"
              className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
            >
              Notes (optional)
            </label>
            <textarea
              id="track-description"
              rows={2}
              maxLength={400}
              disabled={isUploading || cooldown.isBlocked}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Notes"
              className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#00F0FF] focus:outline-none disabled:opacity-60 dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-zinc-100 dark:placeholder:text-zinc-500"
            />
            <p className="mt-1 text-right font-mono text-[11px] tabular-nums text-zinc-400">
              {description.length}/400
            </p>
          </div>

          <div>
            <span className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              {mediaType === 'video' ? 'Video Demo file' : 'Audio Demo file'}{' '}
              <span className="text-[#FF4D5A]">*</span>
            </span>
            <input
              ref={fileInputRef}
              id="track-media-file"
              type="file"
              accept={
                mediaType === 'video'
                  ? '.mp4,.mov,.webm,.m4v,video/*'
                  : 'audio/*,.mp3,.m4a,.wav,.aac,.ogg,.flac,.opus'
              }
              disabled={isUploading || cooldown.isBlocked}
              onChange={handleFileChange}
              className="sr-only"
            />
            <label
              htmlFor="track-media-file"
              className={`mt-1.5 flex min-h-[84px] cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-4 py-3 text-center transition-colors ${
                selectedFile
                  ? 'border-[#00F0FF]/65 bg-[#00F0FF]/5'
                  : 'border-zinc-300 bg-zinc-50 hover:border-[#00F0FF]/60 dark:border-zinc-700 dark:bg-[var(--aftloz-bg)]'
              } ${isUploading || cooldown.isBlocked ? 'pointer-events-none opacity-60' : ''}`}
            >
              {selectedFile ? (
                <div className="flex w-full items-center gap-3 text-left">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#00F0FF]/15 text-cyan-600 dark:text-[#00F0FF]">
                    {mediaType === 'video' ? (
                      <FileVideo className="h-5 w-5" />
                    ) : (
                      <FileAudio className="h-5 w-5" />
                    )}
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
                  <span className="text-xs font-semibold text-cyan-600 dark:text-[#00F0FF]">
                    Change
                  </span>
                </div>
              ) : (
                <>
                  <Upload className="h-5 w-5 text-zinc-400" aria-hidden="true" />
                  <span className="mt-1.5 text-sm font-medium text-zinc-800 dark:text-zinc-200">
                    {mediaType === 'video'
                      ? 'Tap to choose video demo'
                      : 'Tap to choose audio file'}
                  </span>
                  <span className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                    {mediaType === 'video'
                      ? '.mp4, .mov, .webm, .m4v · Max 1:00 · 35 MB'
                      : '.mp3, .m4a, .wav, .aac, .ogg, .flac, .opus · Max 10:00 · 35 MB'}
                  </span>
                </>
              )}
            </label>

            {mediaType === 'video' && videoPreviewUrl ? (
              <div className="mt-3 overflow-hidden rounded-xl border border-zinc-200 bg-black dark:border-zinc-800">
                <video
                  src={videoPreviewUrl}
                  controls
                  playsInline
                  preload="metadata"
                  className="aspect-video w-full object-contain"
                />
              </div>
            ) : null}
          </div>

          <label className="flex min-h-[44px] cursor-pointer items-start gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-[var(--aftloz-bg)]">
            <span className="relative mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center">
              <input
                type="checkbox"
                checked={rightsConfirmed}
                disabled={isUploading || cooldown.isBlocked}
                onChange={(e) => setRightsConfirmed(e.target.checked)}
                className="peer sr-only"
              />
              <span className="flex h-5 w-5 items-center justify-center rounded-md border border-zinc-300 bg-white transition-colors peer-checked:border-[#00F0FF] peer-checked:bg-[#00F0FF] dark:border-zinc-700 dark:bg-zinc-900">
                {rightsConfirmed ? (
                  <Check className="h-3.5 w-3.5 text-[#05080d]" strokeWidth={3} />
                ) : null}
              </span>
            </span>
            <span className="text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
              I own or have permission to share this with the community.
            </span>
          </label>

          {/* 5-Step Upload Diagnostics */}
          {(isUploading || failedStep) ? (
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 dark:border-[#1f2432] dark:bg-[var(--aftloz-bg)]">
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
                {STEP_ORDER.map((step, idx) => {
                  const isFailed = failedStep === step;
                  const isDone =
                    !isFailed &&
                    ((activeStepIdx > idx && !failedStep) ||
                      (failedStep && STEP_ORDER.indexOf(failedStep) > idx));
                  const isCurrent = isUploading && activeStep === step;

                  return (
                    <div
                      key={step}
                      className={`flex items-center gap-1 rounded-lg border px-2 py-1.5 text-[10px] font-bold ${
                        isFailed
                          ? 'border-[#FF4D5A]/60 bg-[#FF4D5A]/15 text-[#FF4D5A]'
                          : isDone
                            ? 'border-emerald-500/45 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                            : isCurrent
                              ? 'border-[#00F0FF]/60 bg-[#00F0FF]/12 text-cyan-700 dark:text-[#00F0FF]'
                              : 'border-zinc-200 bg-white text-zinc-400 dark:border-zinc-800 dark:bg-[#11141c] dark:text-zinc-500'
                      }`}
                    >
                      {isFailed ? (
                        <AlertCircle className="h-3 w-3 shrink-0" />
                      ) : isDone ? (
                        <Check className="h-3 w-3 shrink-0" />
                      ) : isCurrent ? (
                        <Loader2 className="h-3 w-3 shrink-0 animate-spin" />
                      ) : (
                        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-current opacity-50" />
                      )}
                      <span className="truncate">{getStepLabel(step, uploadProgress)}</span>
                    </div>
                  );
                })}
              </div>

              {isUploading ? (
                <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                  <div
                    className="h-full bg-[#00F0FF] transition-[width] duration-150"
                    style={{width: `${uploadProgress}%`}}
                  />
                </div>
              ) : null}
            </div>
          ) : null}

          {formError ? (
            <div
              role="alert"
              className="rounded-xl border border-[#FF4D5A]/65 bg-[#FF4D5A]/15 p-3.5 text-rose-800 dark:text-rose-200"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#FF4D5A]" />
                  <p className="select-all break-all font-mono text-xs font-semibold leading-relaxed">
                    {formError}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyError()}
                  className="inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-lg border border-[#FF4D5A]/45 bg-white/80 px-2.5 text-[11px] font-bold text-[#FF4D5A] hover:bg-white dark:bg-[#11141c] dark:hover:bg-zinc-900"
                >
                  {copiedError ? (
                    <>
                      <Check className="h-3 w-3" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      <span>Copy Error</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          ) : null}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={handleClose}
              disabled={isUploading}
              className="min-h-[44px] rounded-xl px-4 text-sm font-medium text-zinc-600 hover:bg-zinc-100 disabled:opacity-40 dark:text-zinc-400 dark:hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isUploading || cooldown.isBlocked}
              className="aftloz-touch inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#00F0FF] px-5 text-sm font-extrabold text-[#05080d] transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isUploading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>
                    {activeStep
                      ? getStepLabel(activeStep, uploadProgress)
                      : `Uploading... ${uploadProgress}%`}
                  </span>
                </>
              ) : cooldown.isBlocked ? (
                <span>Wait {formatCooldown(cooldown.remainingSeconds)}</span>
              ) : (
                <span>Post Demo</span>
              )}
            </button>
          </div>
        </form>
      </div>

      {/* Unmissable Floating Upload Progress Overlay with Live 5-Step Diagnostics */}
      {isUploading ? (
        <div
          role="status"
          aria-live="polite"
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
        >
          <div className="w-full max-w-sm rounded-2xl border border-[#00F0FF]/55 bg-[#0f131d] p-6 text-white shadow-[0_0_50px_-10px_rgba(0,240,255,0.45)]">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#00F0FF]/15 text-[#00F0FF]">
                  <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
                </span>
                <div>
                  <p className="font-display text-base font-extrabold text-white">
                    {activeStep
                      ? getStepLabel(activeStep, uploadProgress)
                      : 'Uploading to AFTLOZ...'}
                  </p>
                  <p className="mt-0.5 text-xs text-zinc-400">
                    Keep this tab open until upload finishes
                  </p>
                </div>
              </div>
              <span className="font-mono text-xl font-extrabold tabular-nums text-[#00F0FF]">
                {uploadProgress}%
              </span>
            </div>

            <div className="mt-4 h-3 w-full overflow-hidden rounded-full bg-zinc-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#00F0FF] to-[#FFB800] transition-[width] duration-150"
                style={{width: `${uploadProgress}%`}}
              />
            </div>

            <div className="mt-4 space-y-1.5">
              {STEP_ORDER.map((step, idx) => {
                const isDone = activeStepIdx > idx;
                const isCurrent = activeStep === step;
                return (
                  <div
                    key={step}
                    className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
                      isDone
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : isCurrent
                          ? 'bg-[#00F0FF]/15 text-[#00F0FF]'
                          : 'bg-white/[0.03] text-zinc-500'
                    }`}
                  >
                    <span>{getStepLabel(step, uploadProgress)}</span>
                    {isDone ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : isCurrent ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : null}
                  </div>
                );
              })}
            </div>

            {selectedFile ? (
              <p className="mt-3 truncate text-[11px] text-zinc-400">
                {selectedFile.name} · {formatFileSize(selectedFile.size)}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
