import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  FileAudio,
  FileVideo,
  Image as ImageIcon,
  Info,
  Loader2,
  Palette,
  Scissors,
  Tag,
  Upload,
  X,
} from 'lucide-react';
import {motion} from 'motion/react';
import {useEffect, useRef, useState, type ChangeEvent, type FormEvent} from 'react';
import {useToast} from '../../context/ToastContext';
import {COVER_THEMES, getCoverThemeOption} from '../../lib/coverThemes';
import {formatAudioTime, formatFileSize} from '../../lib/formatters';
import {
  MAX_SNIPPET_SECONDS,
  MIN_FULL_MEDIA_SECONDS,
  MIN_SNIPPET_SECONDS,
  buildAutoTitleFromFilename,
  genreNameSchema,
  trackFormSchema,
} from '../../lib/validation';
import {genreService} from '../../services/genreService';
import {tradezService} from '../../services/tradezService';
import {uploadService} from '../../services/uploadService';
import {
  UNDETERMINED_GENRE,
  type AuthProviderType,
  type CloudinaryUploadResult,
  type CooldownStatus,
  type MediaType,
  type Track,
} from '../../types/database';
import {SiteLimitsBanner} from '../layout/SiteLimitsBanner';
import {AudioTrimStudio} from './AudioTrimStudio';
import {VideoTrimStudio} from './VideoTrimStudio';

interface DropMediaModalProps {
  isOpen: boolean;
  userId: string;
  provider: AuthProviderType;
  isOwner?: boolean;
  isTimedOut?: boolean;
  approvedGenres: string[];
  defaultMediaType?: MediaType;
  onClose: () => void;
  onTrackCreated: (createdTrack: Track) => Promise<void> | void;
}

type DiagnosticStep = 'checking' | 'preparing' | 'uploading' | 'saving';
type BackgroundUploadState = 'idle' | 'uploading' | 'ready' | 'error';

const STEP_ORDER: DiagnosticStep[] = [
  'checking',
  'preparing',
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
      return 'Checking';
    case 'preparing':
      return 'Preparing';
    case 'uploading':
      return `Uploading (${uploadPercent}%)`;
    case 'saving':
      return 'Publishing';
  }
}

export function DropMediaModal({
  isOpen,
  userId,
  provider,
  isOwner = false,
  isTimedOut = false,
  approvedGenres,
  defaultMediaType = 'audio',
  onClose,
  onTrackCreated,
}: DropMediaModalProps) {
  const {showError, showSuccess, upsertProgressToast, dismissToast} = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const progressToastIdRef = useRef<string | null>(null);
  const uploadEpochRef = useRef(0);
  const bgUploadPromiseRef = useRef<Promise<CloudinaryUploadResult> | null>(null);
  const bgFullUploadPromiseRef = useRef<Promise<CloudinaryUploadResult> | null>(null);
  const lastAutoTitleRef = useRef<string>('');

  const [mediaType, setMediaType] = useState<MediaType>(defaultMediaType);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [genreChoice, setGenreChoice] = useState<string>(UNDETERMINED_GENRE);
  const [customGenre, setCustomGenre] = useState('');
  const [coverTheme, setCoverTheme] = useState<string>(COVER_THEMES[0].id);
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [coverUploading, setCoverUploading] = useState(false);
  const [rightsConfirmed, setRightsConfirmed] = useState(false);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fullOriginalFile, setFullOriginalFile] = useState<File | null>(null);
  const [fullDurationSeconds, setFullDurationSeconds] = useState<number | null>(null);
  const [fullUploadedAsset, setFullUploadedAsset] = useState<CloudinaryUploadResult | null>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string | null>(null);
  const [detectedDuration, setDetectedDuration] = useState<number | null>(null);
  const [cropSourceFile, setCropSourceFile] = useState<File | null>(null);
  const [cropSourceDuration, setCropSourceDuration] = useState<number | null>(null);
  const [videoTrimFile, setVideoTrimFile] = useState<File | null>(null);
  const [videoTrimDuration, setVideoTrimDuration] = useState<number | null>(null);
  const [bgUploadState, setBgUploadState] = useState<BackgroundUploadState>('idle');
  const [uploadedAsset, setUploadedAsset] = useState<CloudinaryUploadResult | null>(null);

  const [formError, setFormError] = useState<string | null>(null);
  const [copiedError, setCopiedError] = useState(false);
  const [cooldown, setCooldown] = useState<CooldownStatus>({
    isBlocked: false,
    remainingSeconds: 0,
    retryAtIso: null,
    reason: null,
  });
  const [showLimitsInfo, setShowLimitsInfo] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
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
    uploadEpochRef.current += 1;
    bgUploadPromiseRef.current = null;
    bgFullUploadPromiseRef.current = null;
    setSelectedFile(null);
    setFullOriginalFile(null);
    setFullDurationSeconds(null);
    setFullUploadedAsset(null);
    setDetectedDuration(null);
    setCropSourceFile(null);
    setCropSourceDuration(null);
    setVideoTrimFile(null);
    setVideoTrimDuration(null);
    setUploadedAsset(null);
    setBgUploadState('idle');
    setUploadProgress(0);
    setActiveStep(null);
    setFailedStep(null);
    if (videoPreviewUrl) {
      URL.revokeObjectURL(videoPreviewUrl);
      setVideoPreviewUrl(null);
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const resetForm = () => {
    lastAutoTitleRef.current = '';
    setTitle('');
    setDescription('');
    setGenreChoice(UNDETERMINED_GENRE);
    setCustomGenre('');
    setCoverTheme(COVER_THEMES[0].id);
    setCoverUrl(null);
    setCoverUploading(false);
    setRightsConfirmed(false);
    clearSelectedFile();
    setFormError(null);
    setCopiedError(false);
    setShowLimitsInfo(false);
  };

  const handleClose = () => {
    if (isPublishing || coverUploading) return;
    resetForm();
    onClose();
  };

  const handleMediaTypeChange = (nextType: MediaType) => {
    if (isPublishing || nextType === mediaType) return;
    setMediaType(nextType);
    setFormError(null);
    clearSelectedFile();
  };

  const handleCoverImageChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const valid = uploadService.validateImageFile(file);
    if (!valid.valid) {
      showError('Invalid cover image', valid.error);
      if (coverInputRef.current) coverInputRef.current.value = '';
      return;
    }

    setCoverUploading(true);
    try {
      await uploadService.ensureFreshAuthToken();
      const signed = await uploadService.fetchSignedUploadPayload();
      const res = await uploadService.uploadMediaToCloudinary(file, signed);
      setCoverUrl(res.secure_url);
      showSuccess('Cover art ready', 'Custom artwork attached to this drop.');
    } catch (err) {
      showError(
        'Cover upload failed',
        err instanceof Error ? err.message : 'Could not upload cover image.',
      );
    } finally {
      setCoverUploading(false);
      if (coverInputRef.current) coverInputRef.current.value = '';
    }
  };

  const startUploadPipeline = async (
    file: File,
    epoch: number,
  ): Promise<CloudinaryUploadResult> => {
    let step: DiagnosticStep = 'checking';

    try {
      setActiveStep('checking');
      setUploadProgress(6);
      await uploadService.verifyFileReadable(file);

      if (uploadEpochRef.current !== epoch) {
        throw new Error('Upload cancelled.');
      }

      step = 'preparing';
      setActiveStep('preparing');
      setUploadProgress(12);
      await uploadService.ensureFreshAuthToken();

      if (uploadEpochRef.current !== epoch) {
        throw new Error('Upload cancelled.');
      }

      setUploadProgress(18);
      const signed = await uploadService.fetchSignedUploadPayload();

      if (uploadEpochRef.current !== epoch) {
        throw new Error('Upload cancelled.');
      }

      step = 'uploading';
      setActiveStep('uploading');
      setUploadProgress(22);

      const cloudinaryResult = await uploadService.uploadMediaToCloudinary(
        file,
        signed,
        (percent) => {
          if (uploadEpochRef.current !== epoch) return;
          const clamped = Math.max(22, Math.min(95, Math.round(22 + (percent * 73) / 100)));
          setUploadProgress(clamped);
          if (progressToastIdRef.current) {
            progressToastIdRef.current = upsertProgressToast(
              progressToastIdRef.current,
              `Uploading (${percent}%)...`,
              file.name,
              clamped,
            );
          }
        },
      );

      if (uploadEpochRef.current !== epoch) {
        throw new Error('Upload cancelled.');
      }

      if (
        typeof cloudinaryResult.duration === 'number' &&
        Number.isFinite(cloudinaryResult.duration) &&
        cloudinaryResult.duration > MAX_SNIPPET_SECONDS + 1
      ) {
        throw new Error(
          `Feed snippet is ${formatAudioTime(cloudinaryResult.duration)}. Snippets must be ${MIN_SNIPPET_SECONDS}s–${MAX_SNIPPET_SECONDS}s.`,
        );
      }

      setUploadedAsset(cloudinaryResult);
      setBgUploadState('ready');
      setUploadProgress(96);
      return cloudinaryResult;
    } catch (err) {
      if (uploadEpochRef.current === epoch) {
        setBgUploadState('error');
        setFailedStep(step);
        const rawMsg =
          err instanceof Error
            ? err.message
            : 'Network error while uploading. Please try again.';
        setFormError(rawMsg);
      }
      throw err;
    }
  };

  const uploadFullOriginalToVault = async (
    file: File,
    epoch: number,
  ): Promise<CloudinaryUploadResult> => {
    await uploadService.verifyFileReadable(file);
    if (uploadEpochRef.current !== epoch) {
      throw new Error('Upload cancelled.');
    }
    await uploadService.ensureFreshAuthToken();
    if (uploadEpochRef.current !== epoch) {
      throw new Error('Upload cancelled.');
    }
    const signed = await uploadService.fetchSignedUploadPayload();
    if (uploadEpochRef.current !== epoch) {
      throw new Error('Upload cancelled.');
    }
    const result = await uploadService.uploadMediaToCloudinary(file, signed);
    if (uploadEpochRef.current !== epoch) {
      throw new Error('Upload cancelled.');
    }
    setFullUploadedAsset(result);
    return result;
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

      let dur: number | null = null;
      try {
        dur = await uploadService.extractDurationSeconds(file, mediaType);
      } catch {
        dur = null;
      }

      if (dur !== null && dur < MIN_FULL_MEDIA_SECONDS) {
        clearSelectedFile();
        const shortMsg = `${
          mediaType === 'video' ? 'Video' : 'Track'
        } is ${formatAudioTime(dur)}. Full tracks must be at least ${formatAudioTime(MIN_FULL_MEDIA_SECONDS)} so your ${MIN_SNIPPET_SECONDS}–${MAX_SNIPPET_SECONDS}s feed snippet & trade vault stay separate.`;
        setFormError(shortMsg);
        setFailedStep('checking');
        showError('Track too short', shortMsg);
        return;
      }

      clearSelectedFile();
      const nextEpoch = uploadEpochRef.current;
      setFullOriginalFile(file);
      setFullDurationSeconds(dur);

      const autoTitle = buildAutoTitleFromFilename(file.name);
      if (autoTitle) {
        setTitle((prev) => {
          const trimmed = prev.trim();
          if (!trimmed || trimmed === lastAutoTitleRef.current) {
            lastAutoTitleRef.current = autoTitle;
            return autoTitle;
          }
          return prev;
        });
      }

      if (mediaType === 'audio') {
        setCropSourceFile(file);
        setCropSourceDuration(dur);
        const fullPromise = uploadFullOriginalToVault(file, nextEpoch);
        bgFullUploadPromiseRef.current = fullPromise;
        void fullPromise.catch(() => undefined);
      } else {
        setVideoTrimFile(file);
        setVideoTrimDuration(dur);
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
    if (isPublishing || coverUploading) return;
    if (isTimedOut) {
      showError('Account timed out', 'You cannot post demos while timed out.');
      return;
    }
    setFormError(null);
    setFailedStep(null);
    setCopiedError(false);

    try {
      if (!selectedFile) {
        const msg =
          mediaType === 'video'
            ? 'Pick a video file first (.mp4, .mov, .webm, or .m4v).'
            : 'Pick an audio file first (.mp3, .m4a, .wav, .aac, .ogg, .flac, or .opus).';
        setFormError(msg);
        setFailedStep('checking');
        showError('File required', msg);
        return;
      }

      let resolvedGenre = genreChoice;
      let pendingGenreRequest: string | null = null;

      if (genreChoice === '__other__') {
        const parsedCustom = genreNameSchema.safeParse(customGenre);
        if (!parsedCustom.success) {
          const msg =
            parsedCustom.error.issues[0]?.message ?? 'Enter a valid genre name.';
          setFormError(msg);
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
        setFormError(msg);
        setFailedStep('checking');
        showError('Check your demo details', msg);
        return;
      }

      if (
        !uploadedAsset &&
        detectedDuration !== null &&
        detectedDuration > MAX_SNIPPET_SECONDS + 1
      ) {
        const capMsg = `Feed snippet is ${formatAudioTime(detectedDuration)}. Snippets must be ${MIN_SNIPPET_SECONDS}s–${MAX_SNIPPET_SECONDS}s.`;
        setFormError(capMsg);
        setFailedStep('checking');
        showError('Snippet length exceeded', capMsg);
        return;
      }

      setIsPublishing(true);
      progressToastIdRef.current = upsertProgressToast(
        null,
        uploadedAsset ? 'Publishing demo...' : 'Uploading snippet & full track...',
        parsedForm.data.title,
        uploadedAsset ? 96 : Math.max(15, uploadProgress),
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
        setFormError(msg);
        setFailedStep('checking');
        showError('Upload cooldown active', msg);
        return;
      }

      let cloudinaryResult = uploadedAsset;
      if (!cloudinaryResult) {
        if (bgUploadState === 'uploading' && bgUploadPromiseRef.current) {
          cloudinaryResult = await bgUploadPromiseRef.current;
        } else {
          const retryEpoch = uploadEpochRef.current + 1;
          uploadEpochRef.current = retryEpoch;
          setBgUploadState('uploading');
          const promise = startUploadPipeline(selectedFile, retryEpoch);
          bgUploadPromiseRef.current = promise;
          cloudinaryResult = await promise;
        }
      }

      let resolvedFullAsset = fullUploadedAsset;
      if (!resolvedFullAsset && fullOriginalFile) {
        if (bgFullUploadPromiseRef.current) {
          resolvedFullAsset = await bgFullUploadPromiseRef.current.catch(async () =>
            uploadFullOriginalToVault(fullOriginalFile, uploadEpochRef.current),
          );
        } else {
          resolvedFullAsset = await uploadFullOriginalToVault(
            fullOriginalFile,
            uploadEpochRef.current,
          );
        }
      }

      setActiveStep('saving');
      setUploadProgress(98);
      progressToastIdRef.current = upsertProgressToast(
        progressToastIdRef.current,
        'Publishing demo...',
        parsedForm.data.title,
        98,
      );

      const finalDuration =
        typeof cloudinaryResult.duration === 'number' &&
        Number.isFinite(cloudinaryResult.duration)
          ? Math.round(cloudinaryResult.duration * 10) / 10
          : detectedDuration;

      const resolvedFullDur =
        typeof resolvedFullAsset?.duration === 'number' &&
        Number.isFinite(resolvedFullAsset.duration)
          ? Math.round(resolvedFullAsset.duration * 10) / 10
          : fullDurationSeconds;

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
        coverUrl,
        coverTheme,
        fullAudioUrl: resolvedFullAsset?.secure_url ?? null,
        fullCloudinaryPublicId: resolvedFullAsset?.public_id ?? null,
        fullDurationSeconds: resolvedFullDur,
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
        cover_url: createdTrack.cover_url ?? coverUrl,
        cover_theme: createdTrack.cover_theme ?? coverTheme,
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
          : 'Network error while publishing. Please try again.';
      setFailedStep((prev) => prev ?? 'saving');
      setFormError((prev) => prev ?? rawMsg);
      showError('Upload failed', rawMsg);
    } finally {
      if (progressToastIdRef.current) {
        dismissToast(progressToastIdRef.current);
        progressToastIdRef.current = null;
      }
      setIsPublishing(false);
    }
  };

  const activeStepIdx = activeStep ? STEP_ORDER.indexOf(activeStep) : -1;
  const activeCoverThemeObj = getCoverThemeOption(coverTheme);

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drop-track-title"
    >
      <motion.div
        initial={{opacity: 0, y: 18, scale: 0.97}}
        animate={{opacity: 1, y: 0, scale: 1}}
        transition={{type: 'spring', stiffness: 360, damping: 28}}
        className="aftloz-card max-h-[92vh] w-full overflow-y-auto rounded-t-3xl border border-zinc-200 p-5 shadow-2xl sm:max-w-lg sm:rounded-2xl sm:p-6 dark:border-white/[0.1]"
      >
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
              Min 0:30 full track · choose a {MIN_SNIPPET_SECONDS}–{MAX_SNIPPET_SECONDS}s feed snippet · full file stays private for trades.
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
                  ? 'aftloz-accent-soft'
                  : 'text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800'
              }`}
            >
              <Info className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={handleClose}
              disabled={isPublishing || coverUploading}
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

        {isTimedOut ? (
          <div className="mt-4 rounded-xl border border-amber-500/45 bg-amber-500/12 p-3.5 text-xs font-semibold text-amber-800 dark:text-amber-200">
            Your account is currently timed out and cannot drop demos until it ends.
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
          {(['audio', 'video'] as const).map((type) => {
            const active = mediaType === type;
            return (
              <button
                key={type}
                type="button"
                onClick={() => handleMediaTypeChange(type)}
                disabled={isPublishing}
                className={`relative min-h-[40px] whitespace-nowrap rounded-lg px-3 text-xs font-bold transition-colors ${
                  active
                    ? 'text-zinc-900 dark:text-white'
                    : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                }`}
              >
                {active ? (
                  <motion.span
                    layoutId="drop-media-type-pill"
                    transition={{type: 'spring', stiffness: 440, damping: 32}}
                    className="pointer-events-none absolute inset-0 rounded-lg bg-white shadow-sm dark:bg-[#19202e]"
                  />
                ) : null}
                <span className="relative z-10">
                  {type === 'audio' ? 'Audio Demos' : 'Video Demos'}
                </span>
              </button>
            );
          })}
        </div>

        {cropSourceFile ? (
          <AudioTrimStudio
            file={cropSourceFile}
            fallbackDuration={cropSourceDuration}
            onCancel={() => {
              if (!selectedFile) {
                clearSelectedFile();
              } else {
                setCropSourceFile(null);
                setCropSourceDuration(null);
              }
            }}
            onConfirmTrim={(trimmedFile, trimmedDuration, origName) => {
              const nextEpoch = uploadEpochRef.current;
              setCropSourceFile(null);
              setCropSourceDuration(null);
              setSelectedFile(trimmedFile);
              setDetectedDuration(trimmedDuration);
              setUploadedAsset(null);
              setFormError(null);
              setFailedStep(null);

              const autoTitle = buildAutoTitleFromFilename(origName);
              if (autoTitle) {
                setTitle((prev) => {
                  const trimmed = prev.trim();
                  if (!trimmed || trimmed === lastAutoTitleRef.current) {
                    lastAutoTitleRef.current = autoTitle;
                    return autoTitle;
                  }
                  return prev;
                });
              }

              setBgUploadState('uploading');
              const promise = startUploadPipeline(trimmedFile, nextEpoch);
              bgUploadPromiseRef.current = promise;
              void promise.catch(() => undefined);
            }}
          />
        ) : videoTrimFile ? (
          <VideoTrimStudio
            file={videoTrimFile}
            fallbackDuration={videoTrimDuration}
            onCancel={() => {
              if (!selectedFile) {
                clearSelectedFile();
              } else {
                setVideoTrimFile(null);
                setVideoTrimDuration(null);
              }
            }}
            onConfirmTrim={({fullUrl, trimmedUrl, publicId, bytes, durationSeconds, originalFilename}) => {
              const sourceVid = videoTrimFile;
              setVideoTrimFile(null);
              setVideoTrimDuration(null);

              setSelectedFile(sourceVid);
              setDetectedDuration(durationSeconds);
              setUploadedAsset({
                secure_url: trimmedUrl,
                public_id: publicId,
                bytes,
                duration: durationSeconds,
              });
              setFullUploadedAsset({
                secure_url: fullUrl,
                public_id: publicId,
                bytes,
                duration: fullDurationSeconds,
              });
              setBgUploadState('ready');
              setUploadProgress(96);
              setFormError(null);
              setFailedStep(null);

              if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
              setVideoPreviewUrl(URL.createObjectURL(sourceVid));

              const autoTitle = buildAutoTitleFromFilename(originalFilename);
              if (autoTitle) {
                setTitle((prev) => {
                  const trimmed = prev.trim();
                  if (!trimmed || trimmed === lastAutoTitleRef.current) {
                    lastAutoTitleRef.current = autoTitle;
                    return autoTitle;
                  }
                  return prev;
                });
              }
            }}
          />
        ) : (
        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {/* STEP 1: FILE PICKER FIRST */}
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                1. Pick {mediaType === 'video' ? 'Video Demo' : 'Audio Demo'} file{' '}
                <span className="text-[#FF4D5A]">*</span>
              </span>
              {bgUploadState === 'uploading' ? (
                <span className="aftloz-accent-text inline-flex items-center gap-1 font-mono text-[11px] font-bold tabular-nums">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  <span>Uploading {uploadProgress}%</span>
                </span>
              ) : bgUploadState === 'ready' ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Uploaded &amp; Ready</span>
                </span>
              ) : null}
            </div>

            <input
              ref={fileInputRef}
              id="track-media-file"
              type="file"
              accept={
                mediaType === 'video'
                  ? '.mp4,.mov,.webm,.m4v,video/*'
                  : 'audio/*,.mp3,.m4a,.wav,.aac,.ogg,.flac,.opus'
              }
              disabled={isPublishing || cooldown.isBlocked || isTimedOut}
              onChange={handleFileChange}
              className="sr-only"
            />
            <label
              htmlFor="track-media-file"
              className={`mt-1.5 flex min-h-[88px] cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-4 py-3 text-center transition-colors ${
                bgUploadState === 'ready'
                  ? 'border-emerald-500/60 bg-emerald-500/5'
                  : selectedFile
                    ? 'border-[var(--aftloz-accent-border)] bg-[var(--aftloz-accent-soft)]'
                    : 'border-zinc-300 bg-zinc-50 hover:border-[var(--aftloz-accent-border)] dark:border-zinc-700 dark:bg-[var(--aftloz-bg)]'
              } ${isPublishing || cooldown.isBlocked || isTimedOut ? 'pointer-events-none opacity-60' : ''}`}
            >
              {selectedFile ? (
                <div className="w-full space-y-2 text-left">
                  <div className="flex w-full items-center gap-3">
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                        bgUploadState === 'ready'
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : 'aftloz-accent-soft'
                      }`}
                    >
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
                    <span className="aftloz-accent-text shrink-0 text-xs font-semibold">
                      Change
                    </span>
                  </div>

                  {bgUploadState === 'uploading' ? (
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                      <div
                        className="aftloz-accent-bg h-full transition-[width] duration-150"
                        style={{width: `${uploadProgress}%`}}
                      />
                    </div>
                  ) : null}
                </div>
              ) : (
                <>
                  <Upload className="aftloz-accent-text h-5 w-5" aria-hidden="true" />
                  <span className="mt-1.5 text-sm font-semibold text-zinc-800 dark:text-zinc-100">
                    {mediaType === 'video'
                      ? 'Tap to pick a Video Demo'
                      : 'Tap to pick an Audio Demo'}
                  </span>
                  <span className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                    {mediaType === 'video'
                      ? `.mp4, .mov, .webm, .m4v · Min 0:30 full track (${MIN_SNIPPET_SECONDS}–${MAX_SNIPPET_SECONDS}s snippet) · 35 MB`
                      : `.mp3, .m4a, .wav, .aac, .ogg, .flac, .opus · Min 0:30 full track (${MIN_SNIPPET_SECONDS}–${MAX_SNIPPET_SECONDS}s snippet) · 35 MB`}
                  </span>
                </>
              )}
            </label>

            {fullOriginalFile && selectedFile ? (
              <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                <span className="truncate">
                  {MIN_SNIPPET_SECONDS}–{MAX_SNIPPET_SECONDS}s snippet ready · full file archived for trades
                </span>
                <button
                  type="button"
                  disabled={isPublishing}
                  onClick={() => {
                    if (mediaType === 'video') {
                      setVideoTrimFile(fullOriginalFile);
                      setVideoTrimDuration(fullDurationSeconds);
                    } else {
                      setCropSourceFile(fullOriginalFile);
                      setCropSourceDuration(fullDurationSeconds);
                    }
                  }}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11px] font-bold text-zinc-700 hover:border-[var(--aftloz-accent-border)] hover:text-[var(--aftloz-accent)] dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-zinc-200"
                >
                  <Scissors className="h-3 w-3" />
                  <span>Re-cut Snippet</span>
                </button>
              </div>
            ) : null}

            {mediaType === 'video' && videoPreviewUrl && selectedFile ? (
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

          {/* STEP 2: TITLE */}
          <div>
            <label
              htmlFor="track-title"
              className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
            >
              2. Title <span className="text-[#FF4D5A]">*</span>
            </label>
            <input
              id="track-title"
              type="text"
              maxLength={80}
              required
              disabled={isPublishing || cooldown.isBlocked || isTimedOut}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Auto-fills from your filename — edit anytime"
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[var(--aftloz-accent)] focus:outline-none disabled:opacity-60 dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-zinc-100 dark:placeholder:text-zinc-500"
            />
            <p className="mt-1 text-right font-mono text-[11px] tabular-nums text-zinc-400">
              {title.length}/80
            </p>
          </div>

          {/* COVER ART & GLOW THEME PICKER */}
          <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)]">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                <Palette className="aftloz-accent-text h-3.5 w-3.5" aria-hidden="true" />
                <span>Cover Art / Glow Theme</span>
              </span>
              {coverUrl ? (
                <button
                  type="button"
                  onClick={() => setCoverUrl(null)}
                  className="text-[11px] font-bold text-[#FF4D5A] hover:underline"
                >
                  Remove Photo
                </button>
              ) : null}
            </div>

            <div className="mt-2.5 flex items-center gap-3">
              {/* Live Art Preview */}
              <div
                className="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/15"
                style={{
                  background: coverUrl ? undefined : activeCoverThemeObj.gradient,
                  boxShadow: `0 0 18px -4px ${activeCoverThemeObj.glow}`,
                }}
              >
                {coverUrl ? (
                  <img
                    src={coverUrl}
                    alt="Cover preview"
                    className="h-full w-full object-cover"
                  />
                ) : mediaType === 'video' ? (
                  <FileVideo className="h-5 w-5" style={{color: activeCoverThemeObj.accentText}} />
                ) : (
                  <FileAudio className="h-5 w-5" style={{color: activeCoverThemeObj.accentText}} />
                )}
              </div>

              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {COVER_THEMES.map((theme) => {
                    const selected = coverTheme === theme.id;
                    return (
                      <button
                        key={theme.id}
                        type="button"
                        onClick={() => setCoverTheme(theme.id)}
                        title={theme.label}
                        aria-label={`Cover theme ${theme.label}`}
                        className={`h-7 w-7 rounded-lg border transition-transform hover:scale-105 ${
                          selected
                            ? 'scale-105 border-white ring-2 ring-[var(--aftloz-accent)]'
                            : 'border-white/20 opacity-80'
                        }`}
                        style={{background: theme.gradient}}
                      />
                    );
                  })}

                  <input
                    ref={coverInputRef}
                    id="track-cover-upload"
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp,.gif,image/*"
                    disabled={isPublishing || coverUploading}
                    onChange={handleCoverImageChange}
                    className="sr-only"
                  />
                  <label
                    htmlFor="track-cover-upload"
                    className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border border-zinc-300 bg-white px-2.5 text-[11px] font-bold text-zinc-700 hover:border-[var(--aftloz-accent-border)] dark:border-white/15 dark:bg-[var(--aftloz-surface)] dark:text-zinc-200"
                  >
                    {coverUploading ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <ImageIcon className="h-3 w-3" />
                    )}
                    <span>{coverUrl ? 'Change Art' : 'Upload Photo'}</span>
                  </label>
                </div>
              </div>
            </div>
          </div>

          {/* Genre Picker */}
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                <Tag className="aftloz-accent-text h-3.5 w-3.5" aria-hidden="true" />
                <span>Genre</span>
              </span>
              <button
                type="button"
                disabled={isPublishing || cooldown.isBlocked}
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
                    disabled={isPublishing || cooldown.isBlocked}
                    onClick={() => setGenreChoice(genre)}
                    className={`min-h-[34px] rounded-xl border px-3 text-xs font-bold transition-colors ${
                      selected
                        ? 'aftloz-accent-soft'
                        : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-300 dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-zinc-300'
                    }`}
                  >
                    {genre}
                  </button>
                );
              })}

              <button
                type="button"
                disabled={isPublishing || cooldown.isBlocked}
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
                  disabled={isPublishing || cooldown.isBlocked}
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
              disabled={isPublishing || cooldown.isBlocked}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Studio setup, BPM, or trade notes..."
              className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[var(--aftloz-accent)] focus:outline-none disabled:opacity-60 dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-zinc-100 dark:placeholder:text-zinc-500"
            />
            <p className="mt-1 text-right font-mono text-[11px] tabular-nums text-zinc-400">
              {description.length}/400
            </p>
          </div>

          <label className="flex min-h-[44px] cursor-pointer items-start gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-[var(--aftloz-bg)]">
            <span className="relative mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center">
              <input
                type="checkbox"
                checked={rightsConfirmed}
                disabled={isPublishing || cooldown.isBlocked}
                onChange={(e) => setRightsConfirmed(e.target.checked)}
                className="peer sr-only"
              />
              <span className="flex h-5 w-5 items-center justify-center rounded-md border border-zinc-300 bg-white transition-colors peer-checked:border-[var(--aftloz-accent)] peer-checked:bg-[var(--aftloz-accent)] dark:border-zinc-700 dark:bg-zinc-900">
                {rightsConfirmed ? (
                  <Check className="h-3.5 w-3.5 text-[#05080d]" strokeWidth={3} />
                ) : null}
              </span>
            </span>
            <span className="text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
              I own or have permission to share this with the community.
            </span>
          </label>

          {/* Clean Upload Progress Strip */}
          {bgUploadState === 'uploading' || isPublishing || failedStep ? (
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)]">
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {STEP_ORDER.map((step, idx) => {
                  const isFailed = failedStep === step;
                  const isDone =
                    !isFailed &&
                    ((activeStepIdx > idx && !failedStep) ||
                      (bgUploadState === 'ready' && idx <= 2) ||
                      (failedStep && STEP_ORDER.indexOf(failedStep) > idx));
                  const isCurrent =
                    (bgUploadState === 'uploading' || isPublishing) && activeStep === step;

                  return (
                    <div
                      key={step}
                      className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[10px] font-bold ${
                        isFailed
                          ? 'border-[#FF4D5A]/60 bg-[#FF4D5A]/15 text-[#FF4D5A]'
                          : isDone
                            ? 'border-emerald-500/45 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                            : isCurrent
                              ? 'aftloz-accent-soft'
                              : 'border-zinc-200 bg-white text-zinc-400 dark:border-white/[0.06] dark:bg-[var(--aftloz-surface)] dark:text-zinc-500'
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
              disabled={isPublishing || coverUploading}
              className="min-h-[44px] rounded-xl px-4 text-sm font-medium text-zinc-600 hover:bg-zinc-100 disabled:opacity-40 dark:text-zinc-400 dark:hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPublishing || coverUploading || cooldown.isBlocked || isTimedOut}
              className="aftloz-touch aftloz-accent-bg inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 text-sm font-extrabold transition-all hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isPublishing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>
                    {activeStep
                      ? getStepLabel(activeStep, uploadProgress)
                      : `Publishing... ${uploadProgress}%`}
                  </span>
                </>
              ) : cooldown.isBlocked ? (
                <span>Wait {formatCooldown(cooldown.remainingSeconds)}</span>
              ) : bgUploadState === 'ready' ? (
                <span>Publish Demo</span>
              ) : (
                <span>Post Demo</span>
              )}
            </button>
          </div>
        </form>
        )}
      </motion.div>

      {isPublishing ? (
        <div
          role="status"
          aria-live="polite"
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
        >
          <div className="aftloz-glass w-full max-w-sm rounded-2xl border border-[var(--aftloz-accent-border)] bg-[#0f131d]/95 p-6 text-white shadow-[0_0_50px_-10px_var(--aftloz-glow)]">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="aftloz-accent-soft flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border">
                  <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
                </span>
                <div>
                  <p className="font-display text-base font-extrabold text-white">
                    {activeStep
                      ? getStepLabel(activeStep, uploadProgress)
                      : 'Publishing to AFTLOZ...'}
                  </p>
                  <p className="mt-0.5 text-xs text-zinc-400">
                    Almost live...
                  </p>
                </div>
              </div>
              <span className="aftloz-accent-text font-mono text-xl font-extrabold tabular-nums">
                {uploadProgress}%
              </span>
            </div>

            <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-zinc-800">
              <div
                className="aftloz-accent-bg h-full rounded-full transition-[width] duration-150"
                style={{width: `${uploadProgress}%`}}
              />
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
