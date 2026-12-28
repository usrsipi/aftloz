import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  FileAudio,
  FileVideo,
  Image as ImageIcon,
  Link2,
  ListMusic,
  Loader2,
  Palette,
  Radio,
  Scissors,
  Tag,
  Tv2,
  Upload,
  X,
} from 'lucide-react';
import {motion} from 'motion/react';
import {useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent} from 'react';
import {useToast} from '../../context/ToastContext';
import {applyVideoTrimTransform} from '../../lib/cloudinaryUrl';
import {COVER_THEMES, getCoverThemeOption} from '../../lib/coverThemes';
import {
  isEmbedMediaType,
  parseExternalEmbedUrl,
  validateEmbedViaOEmbed,
} from '../../lib/embedMedia';
import {formatAudioTime, formatFileSize} from '../../lib/formatters';
import {
  extractWaveformPeaksFromBlob,
  setCachedWaveformPeaks,
} from '../../lib/waveformPeaks';
import {
  MAX_SNIPPET_SECONDS,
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
  const {showError, showSuccess} = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const uploadEpochRef = useRef(0);
  const bgUploadPromiseRef = useRef<Promise<CloudinaryUploadResult> | null>(null);
  const lastAutoTitleRef = useRef<string>('');

  const [sourceMode, setSourceMode] = useState<'file' | 'link'>('file');
  const [embedUrlInput, setEmbedUrlInput] = useState('');
  const [mediaType, setMediaType] = useState<MediaType>(
    isEmbedMediaType(defaultMediaType) ? 'audio' : defaultMediaType,
  );
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [genreChoice, setGenreChoice] = useState<string>(UNDETERMINED_GENRE);
  const [customGenre, setCustomGenre] = useState('');
  const [coverTheme, setCoverTheme] = useState<string>(COVER_THEMES[0].id);
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [coverUploading, setCoverUploading] = useState(false);
  const [rightsConfirmed, setRightsConfirmed] = useState(false);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [trimSourceFile, setTrimSourceFile] = useState<File | null>(null);
  const [trimSourceDuration, setTrimSourceDuration] = useState<number | null>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string | null>(null);
  const [detectedDuration, setDetectedDuration] = useState<number | null>(null);
  const [cropSourceFile, setCropSourceFile] = useState<File | null>(null);
  const [cropSourceDuration, setCropSourceDuration] = useState<number | null>(null);
  const [videoTrimFile, setVideoTrimFile] = useState<File | null>(null);
  const [videoTrimDuration, setVideoTrimDuration] = useState<number | null>(null);
  const [pendingVideoTrim, setPendingVideoTrim] = useState<{
    startSec: number;
    endSec: number;
  } | null>(null);
  const [bgUploadState, setBgUploadState] = useState<BackgroundUploadState>('idle');
  const [uploadedAsset, setUploadedAsset] = useState<CloudinaryUploadResult | null>(null);
  const [trimmedPeaks, setTrimmedPeaks] = useState<number[] | null>(null);

  const [formError, setFormError] = useState<string | null>(null);
  const [copiedError, setCopiedError] = useState(false);
  const [cooldown, setCooldown] = useState<CooldownStatus>({
    isBlocked: false,
    remainingSeconds: 0,
    retryAtIso: null,
    reason: null,
  });
  const [isPublishing, setIsPublishing] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [activeStep, setActiveStep] = useState<DiagnosticStep | null>(null);
  const [failedStep, setFailedStep] = useState<DiagnosticStep | null>(null);

  const [fetchingEmbedMeta, setFetchingEmbedMeta] = useState(false);
  const [resolvedEmbedThumb, setResolvedEmbedThumb] = useState<string | null>(null);

  const parsedEmbed = useMemo(
    () => (sourceMode === 'link' ? parseExternalEmbedUrl(embedUrlInput) : null),
    [sourceMode, embedUrlInput],
  );

  // Auto-fill real Title (and preview thumbnail) immediately when a YouTube, Spotify, or TikTok URL is pasted
  useEffect(() => {
    if (!isOpen || sourceMode !== 'link' || !parsedEmbed) {
      setFetchingEmbedMeta(false);
      setResolvedEmbedThumb(null);
      return;
    }

    let cancelled = false;
    setResolvedEmbedThumb(parsedEmbed.thumbnailUrl ?? null);
    setFetchingEmbedMeta(true);

    const timer = window.setTimeout(() => {
      void validateEmbedViaOEmbed(parsedEmbed)
        .then((res) => {
          if (cancelled) return;
          if (res.thumbnailUrl) {
            setResolvedEmbedThumb(res.thumbnailUrl);
          }
          const fetchedTitle = res.title?.trim();
          if (fetchedTitle) {
            const safeTitle = fetchedTitle.slice(0, 80);
            setTitle((prev) => {
              const trimmed = prev.trim();
              if (!trimmed || trimmed === lastAutoTitleRef.current) {
                lastAutoTitleRef.current = safeTitle;
                return safeTitle;
              }
              return prev;
            });
          }
        })
        .finally(() => {
          if (!cancelled) setFetchingEmbedMeta(false);
        });
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isOpen, sourceMode, parsedEmbed]);

  useEffect(() => {
    if (isOpen) {
      if (isEmbedMediaType(defaultMediaType)) {
        setSourceMode('link');
      } else {
        setSourceMode('file');
        setMediaType(defaultMediaType);
      }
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

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isPublishing && !coverUploading) {
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isPublishing, coverUploading, onClose]);

  if (!isOpen) return null;

  const clearSelectedFile = () => {
    uploadEpochRef.current += 1;
    bgUploadPromiseRef.current = null;
    setSelectedFile(null);
    setTrimSourceFile(null);
    setTrimSourceDuration(null);
    setDetectedDuration(null);
    setCropSourceFile(null);
    setCropSourceDuration(null);
    setVideoTrimFile(null);
    setVideoTrimDuration(null);
    setPendingVideoTrim(null);
    setUploadedAsset(null);
    setTrimmedPeaks(null);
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
    setSourceMode('file');
    setEmbedUrlInput('');
    setResolvedEmbedThumb(null);
    setFetchingEmbedMeta(false);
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
  };

  const handleClose = () => {
    if (isPublishing || coverUploading) return;
    resetForm();
    onClose();
  };

  const handleSelectTab = (next: 'audio' | 'video' | 'link') => {
    if (isPublishing) return;
    setFormError(null);
    if (next === 'link') {
      setSourceMode('link');
      clearSelectedFile();
      return;
    }
    const changed = sourceMode !== 'file' || next !== mediaType;
    setSourceMode('file');
    setMediaType(next);
    if (changed) {
      clearSelectedFile();
    }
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
        },
      );

      if (uploadEpochRef.current !== epoch) {
        throw new Error('Upload cancelled.');
      }

      if (
        !pendingVideoTrim &&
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

      clearSelectedFile();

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

      const needsTrim = dur !== null && dur > MAX_SNIPPET_SECONDS + 0.5;
      if (needsTrim) {
        setTrimSourceFile(file);
        setTrimSourceDuration(dur);
        if (mediaType === 'audio') {
          setCropSourceFile(file);
          setCropSourceDuration(dur);
        } else {
          setVideoTrimFile(file);
          setVideoTrimDuration(dur);
        }
        return;
      }

      // Short demo (<=20s): keep locally until user clicks Publish Demo
      setSelectedFile(file);
      setDetectedDuration(dur);
      setPendingVideoTrim(null);
      if (mediaType === 'video') {
        setVideoPreviewUrl(URL.createObjectURL(file));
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
      // --- Shared validation (genre + fields) ---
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

      if (sourceMode === 'link') {
        if (!parsedEmbed) {
          const msg = 'Paste a valid HTTPS YouTube, Spotify, or TikTok link (tracks, albums, videos, or playlists).';
          setFormError(msg);
          setFailedStep('checking');
          showError('Invalid link', msg);
          return;
        }

        const parsedForm = trackFormSchema.safeParse({
          title,
          description,
          genre: resolvedGenre,
          mediaType: parsedEmbed.provider,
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

        setIsPublishing(true);
        setActiveStep('checking');
        setUploadProgress(25);

        const embedCheck = await validateEmbedViaOEmbed(parsedEmbed);
        if (!embedCheck.valid) {
          const msg =
            embedCheck.reason ??
            'This link appears private, deleted, or unavailable to embed.';
          setFormError(msg);
          setFailedStep('checking');
          showError('Link unavailable', msg);
          return;
        }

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

        setActiveStep('saving');
        setUploadProgress(80);

        const createdTrack = await tradezService.createTrack({
          userId,
          provider,
          title: parsedForm.data.title,
          description: parsedForm.data.description,
          genre: parsedForm.data.genre,
          audioUrl: parsedEmbed.canonicalUrl,
          cloudinaryPublicId: parsedEmbed.storagePublicId,
          durationSeconds: null,
          fileSizeBytes: 0,
          mediaType: parsedEmbed.provider,
          coverUrl:
            coverUrl ??
            embedCheck.thumbnailUrl ??
            resolvedEmbedThumb ??
            parsedEmbed.thumbnailUrl,
          coverTheme,
        });

        if (pendingGenreRequest) {
          await genreService
            .submitGenreRequest({
              userId,
              provider,
              requestedGenre: pendingGenreRequest,
              trackId: createdTrack.id,
              trackTitle: createdTrack.title,
              mediaType: parsedEmbed.provider,
            })
            .catch(() => undefined);
        }

        setUploadProgress(100);
        showSuccess(
          `${parsedEmbed.providerLabel} shared`,
          pendingGenreRequest
            ? `"${parsedForm.data.title}" is live! Genre "${pendingGenreRequest}" sent for review.`
            : `"${parsedForm.data.title}" is live on AFTLOZ.`,
        );
        await onTrackCreated({
          ...createdTrack,
          genre: createdTrack.genre ?? parsedForm.data.genre,
          media_type: parsedEmbed.provider,
          cover_url: createdTrack.cover_url ?? coverUrl ?? parsedEmbed.thumbnailUrl,
          cover_theme: createdTrack.cover_theme ?? coverTheme,
        });
        resetForm();
        onClose();
        return;
      }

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

      // Reuse exact peak slice from AudioTrimStudio when available; otherwise extract once
      let waveformPeaks: number[] | null = mediaType === 'audio' ? trimmedPeaks : null;
      if (mediaType === 'audio' && (!waveformPeaks || waveformPeaks.length < 16)) {
        setActiveStep('preparing');
        waveformPeaks = await extractWaveformPeaksFromBlob(selectedFile, 72).catch(
          () => null,
        );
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

      setActiveStep('saving');
      setUploadProgress(98);

      const finalUrl = pendingVideoTrim
        ? applyVideoTrimTransform(
            cloudinaryResult.secure_url,
            pendingVideoTrim.startSec,
            pendingVideoTrim.endSec,
          )
        : cloudinaryResult.secure_url;

      const finalDuration = pendingVideoTrim
        ? Math.max(1, Math.round(pendingVideoTrim.endSec - pendingVideoTrim.startSec))
        : typeof cloudinaryResult.duration === 'number' &&
            Number.isFinite(cloudinaryResult.duration)
          ? Math.round(cloudinaryResult.duration * 10) / 10
          : detectedDuration;

      const createdTrack = await tradezService.createTrack({
        userId,
        provider,
        title: parsedForm.data.title,
        description: parsedForm.data.description,
        genre: parsedForm.data.genre,
        audioUrl: finalUrl,
        cloudinaryPublicId: cloudinaryResult.public_id,
        durationSeconds: finalDuration,
        fileSizeBytes: cloudinaryResult.bytes ?? selectedFile.size,
        mediaType: parsedForm.data.mediaType,
        coverUrl,
        coverTheme,
        waveformPeaks,
      });

      if (waveformPeaks && waveformPeaks.length >= 16) {
        setCachedWaveformPeaks(createdTrack.id, waveformPeaks);
      }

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
        waveform_peaks: createdTrack.waveform_peaks ?? waveformPeaks,
      });
      resetForm();
      onClose();
    } catch (err) {
      const rawMsg =
        err instanceof Error
          ? err.message
          : 'Network error while publishing. Please try again.';
      setFailedStep((prev) => prev ?? 'saving');
      setFormError((prev) => prev ?? rawMsg);
      showError('Upload failed', rawMsg);
    } finally {
      setIsPublishing(false);
    }
  };

  const activeStepIdx = activeStep ? STEP_ORDER.indexOf(activeStep) : -1;
  const activeCoverThemeObj = getCoverThemeOption(coverTheme);
  const hasValidSource =
    sourceMode === 'link' ? Boolean(parsedEmbed) : Boolean(selectedFile);
  const hasValidGenreChoice =
    genreChoice !== '__other__' || customGenre.trim().length > 0;
  const canSubmit =
    hasValidSource &&
    title.trim().length > 0 &&
    hasValidGenreChoice &&
    rightsConfirmed &&
    !isPublishing &&
    !coverUploading &&
    !cooldown.isBlocked &&
    !isTimedOut;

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
          <h2
            id="drop-track-title"
            className="font-display text-lg font-bold tracking-tight text-zinc-900 dark:text-white"
          >
            Drop a Demo
          </h2>
          <button
            type="button"
            onClick={handleClose}
            disabled={isPublishing || coverUploading}
            aria-label="Close modal"
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 disabled:opacity-40 dark:text-zinc-400 dark:hover:bg-white/[0.06]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {isTimedOut ? (
          <div className="mt-4 rounded-xl border border-[#C9B086]/30 bg-[#C9B086]/10 p-3 text-xs font-medium text-[#7A613E] dark:text-[#DFCFAF]">
            Your account is currently timed out and cannot drop demos until it ends.
          </div>
        ) : null}

        {cooldown.isBlocked ? (
          <div
            role="status"
            className="aftloz-accent-soft mt-4 flex items-center gap-2.5 rounded-xl border p-3 text-xs font-medium"
          >
            <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Cooldown active — ready in{' '}
              <span className="font-mono font-semibold tabular-nums">
                {formatCooldown(cooldown.remainingSeconds)}
              </span>
            </span>
          </div>
        ) : null}

        <div className="mt-4 grid grid-cols-3 gap-1 rounded-xl border border-zinc-200/80 bg-zinc-100 p-1 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)]">
          {(
            [
              {id: 'audio' as const, label: 'Audio'},
              {id: 'video' as const, label: 'Video'},
              {id: 'link' as const, label: 'Link'},
            ] as const
          ).map((tab) => {
            const active =
              tab.id === 'link'
                ? sourceMode === 'link'
                : sourceMode === 'file' && mediaType === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSelectTab(tab.id)}
                disabled={isPublishing}
                className={`relative min-h-[38px] whitespace-nowrap rounded-lg px-2 text-xs font-semibold transition-colors ${
                  active
                    ? 'text-zinc-900 dark:text-white'
                    : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                }`}
              >
                {active ? (
                  <motion.span
                    layoutId="drop-media-type-pill"
                    transition={{type: 'spring', stiffness: 440, damping: 32}}
                    className="pointer-events-none absolute inset-0 rounded-lg bg-white shadow-sm dark:bg-[var(--aftloz-surface)]"
                  />
                ) : null}
                <span className="relative z-10">{tab.label}</span>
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
            onConfirmTrim={(trimmedFile, trimmedDuration, origName, peaks) => {
              setCropSourceFile(null);
              setCropSourceDuration(null);
              setSelectedFile(trimmedFile);
              setDetectedDuration(trimmedDuration);
              setTrimmedPeaks(peaks ?? null);
              setPendingVideoTrim(null);
              setUploadedAsset(null);
              setBgUploadState('idle');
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
            }}
          />
        ) : videoTrimFile ? (
          <VideoTrimStudio
            file={videoTrimFile}
            fallbackDuration={videoTrimDuration}
            deferUpload
            onCancel={() => {
              if (!selectedFile) {
                clearSelectedFile();
              } else {
                setVideoTrimFile(null);
                setVideoTrimDuration(null);
              }
            }}
            onConfirmTrimRange={({startSec, endSec, durationSeconds, originalFilename}) => {
              const sourceVid = videoTrimFile;
              setVideoTrimFile(null);
              setVideoTrimDuration(null);

              setSelectedFile(sourceVid);
              setDetectedDuration(durationSeconds);
              setPendingVideoTrim({startSec, endSec});
              setUploadedAsset(null);
              setBgUploadState('idle');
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
          {sourceMode === 'link' ? (
            <div className="space-y-2.5">
              <label
                htmlFor="track-embed-url"
                className="flex items-center gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                <Link2 className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                <span>YouTube, Spotify, or TikTok link</span>
              </label>
              <input
                id="track-embed-url"
                type="url"
                disabled={isPublishing || cooldown.isBlocked || isTimedOut}
                value={embedUrlInput}
                onChange={(e) => {
                  setEmbedUrlInput(e.target.value);
                  setFormError(null);
                }}
                placeholder="https://open.spotify.com/track/... or YouTube / TikTok URL"
                className="min-h-[42px] w-full rounded-xl border border-zinc-200/80 bg-zinc-50 px-3.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[var(--aftloz-accent)] focus:outline-none disabled:opacity-60 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-100 dark:placeholder:text-[#a1a1aa]"
              />
              {embedUrlInput.trim().length > 0 ? (
                parsedEmbed ? (
                  <div className="flex items-center gap-3 rounded-xl border border-zinc-200/80 bg-zinc-50 p-2.5 dark:border-white/[0.08] dark:bg-[#0D0D10]">
                    {resolvedEmbedThumb || parsedEmbed.thumbnailUrl ? (
                      <img
                        src={resolvedEmbedThumb ?? parsedEmbed.thumbnailUrl ?? ''}
                        alt=""
                        className="h-11 w-16 shrink-0 rounded-lg object-cover"
                      />
                    ) : (
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-[#141417] text-zinc-200">
                        {parsedEmbed.isPlaylist ? (
                          <ListMusic className="h-4 w-4" aria-hidden="true" />
                        ) : parsedEmbed.provider === 'spotify' ? (
                          <Radio className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Tv2 className="h-4 w-4" aria-hidden="true" />
                        )}
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        {fetchingEmbedMeta
                          ? `Fetching ${parsedEmbed.providerLabel} details...`
                          : `${parsedEmbed.providerLabel} ready`}
                      </p>
                      <p className="truncate font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                        {parsedEmbed.canonicalUrl}
                      </p>
                    </div>
                    {fetchingEmbedMeta ? (
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin text-zinc-400" aria-hidden="true" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-[#8BA695]" aria-hidden="true" />
                    )}
                  </div>
                ) : (
                  <p className="text-[11px] font-medium text-[#B87A70]">
                    Use an HTTPS link from youtube.com, youtu.be, open.spotify.com (track, album, playlist, episode), or tiktok.com.
                  </p>
                )
              ) : (
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Live Feed is for demos & WIPs. Spotify shares post as simple listens without trade pressure. Private/deleted links are checked before publishing.
                </p>
              )}
            </div>
          ) : (
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                {mediaType === 'video' ? 'Video file' : 'Audio file'}
              </span>
              {bgUploadState === 'uploading' ? (
                <span className="aftloz-accent-text inline-flex items-center gap-1 font-mono text-[11px] font-semibold tabular-nums">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  <span>{uploadProgress}%</span>
                </span>
              ) : bgUploadState === 'ready' ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#5F7C6A] dark:text-[#A9C2B2]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Ready</span>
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
              className={`mt-1.5 flex min-h-[64px] cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-2.5 transition-colors ${
                bgUploadState === 'ready'
                  ? 'border-[#8BA695]/50 bg-[#8BA695]/5'
                  : selectedFile
                    ? 'border-[var(--aftloz-accent-border)] bg-[var(--aftloz-accent-soft)]'
                    : 'border-zinc-200/80 bg-zinc-50 hover:border-[var(--aftloz-accent-border)] dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)]'
              } ${isPublishing || cooldown.isBlocked || isTimedOut ? 'pointer-events-none opacity-60' : ''}`}
            >
              {selectedFile ? (
                <div className="w-full space-y-2 text-left">
                  <div className="flex w-full items-center gap-3">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                        bgUploadState === 'ready'
                          ? 'bg-[#8BA695]/15 text-[#5F7C6A] dark:text-[#A9C2B2]'
                          : 'aftloz-accent-soft'
                      }`}
                    >
                      {mediaType === 'video' ? (
                        <FileVideo className="h-4 w-4" />
                      ) : (
                        <FileAudio className="h-4 w-4" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        {selectedFile.name}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400">
                        {formatFileSize(selectedFile.size)}
                        {detectedDuration ? ` · ${formatAudioTime(detectedDuration)}` : ''}
                      </p>
                    </div>
                    <span className="aftloz-accent-text shrink-0 text-xs font-semibold">
                      Change
                    </span>
                  </div>

                  {bgUploadState === 'uploading' ? (
                    <div className="h-1 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                      <div
                        className="aftloz-accent-bg h-full transition-[width] duration-150"
                        style={{width: `${uploadProgress}%`}}
                      />
                    </div>
                  ) : null}
                </div>
              ) : (
                <>
                  <div className="aftloz-accent-soft flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border">
                    <Upload className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1 text-left">
                    <p className="text-xs font-semibold text-zinc-800 dark:text-zinc-100">
                      {mediaType === 'video' ? 'Choose video clip' : 'Choose audio file'}
                    </p>
                    <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                      {mediaType === 'video'
                        ? `.mp4, .mov, .webm · up to 35 MB (trimmed to ${MIN_SNIPPET_SECONDS}–${MAX_SNIPPET_SECONDS}s)`
                        : `.mp3, .wav, .m4a, .flac · up to 35 MB (trimmed to ${MIN_SNIPPET_SECONDS}–${MAX_SNIPPET_SECONDS}s snippet)`}
                    </p>
                  </div>
                </>
              )}
            </label>

            {trimSourceFile && selectedFile ? (
              <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                <span className="truncate">
                  {MIN_SNIPPET_SECONDS}–{MAX_SNIPPET_SECONDS}s snippet ready
                </span>
                <button
                  type="button"
                  disabled={isPublishing}
                  onClick={() => {
                    if (mediaType === 'video') {
                      setVideoTrimFile(trimSourceFile);
                      setVideoTrimDuration(trimSourceDuration);
                    } else {
                      setCropSourceFile(trimSourceFile);
                      setCropSourceDuration(trimSourceDuration);
                    }
                  }}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-zinc-200/80 bg-zinc-50 px-2.5 py-1 text-[11px] font-semibold text-zinc-700 hover:border-[var(--aftloz-accent-border)] hover:text-[var(--aftloz-accent)] dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-200"
                >
                  <Scissors className="h-3 w-3" />
                  <span>Re-trim</span>
                </button>
              </div>
            ) : null}

            {mediaType === 'video' && videoPreviewUrl && selectedFile ? (
              <div className="mt-2.5 overflow-hidden rounded-xl border border-zinc-200/80 bg-black dark:border-white/[0.08]">
                <video
                  src={videoPreviewUrl}
                  controls
                  playsInline
                  preload="metadata"
                  className="aspect-video max-h-48 w-full object-contain"
                />
              </div>
            ) : null}
          </div>
          )}

          <div>
            <div className="flex items-center justify-between">
              <label
                htmlFor="track-title"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                Title
              </label>
              <span className="font-mono text-[10px] tabular-nums text-zinc-400">
                {title.length}/80
              </span>
            </div>
            <input
              id="track-title"
              type="text"
              maxLength={80}
              required
              disabled={isPublishing || cooldown.isBlocked || isTimedOut}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Demo title"
              className="mt-1.5 min-h-[42px] w-full rounded-xl border border-zinc-200/80 bg-zinc-50 px-3.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[var(--aftloz-accent)] focus:outline-none disabled:opacity-60 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-100 dark:placeholder:text-[#a1a1aa]"
            />
          </div>

          <div className="space-y-2.5 border-t border-zinc-200/70 pt-3.5 dark:border-white/[0.06]">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                <Palette className="aftloz-accent-text h-3.5 w-3.5" aria-hidden="true" />
                <span>Artwork</span>
              </span>
              {coverUrl ? (
                <button
                  type="button"
                  onClick={() => setCoverUrl(null)}
                  className="text-[11px] font-semibold text-[#B87A70] hover:underline"
                >
                  Remove photo
                </button>
              ) : null}
            </div>

            <div className="flex items-center gap-3">
              <div
                className="relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/[0.08]"
                style={{
                  background: coverUrl ? undefined : activeCoverThemeObj.gradient,
                }}
              >
                {coverUrl ? (
                  <img
                    src={coverUrl}
                    alt="Cover preview"
                    className="h-full w-full object-cover"
                  />
                ) : sourceMode === 'link' ? (
                  <Link2 className="h-4 w-4" style={{color: activeCoverThemeObj.accentText}} />
                ) : mediaType === 'video' ? (
                  <FileVideo className="h-4 w-4" style={{color: activeCoverThemeObj.accentText}} />
                ) : (
                  <FileAudio className="h-4 w-4" style={{color: activeCoverThemeObj.accentText}} />
                )}
              </div>

              <div className="min-w-0 flex-1">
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
                        className={`h-6 w-6 rounded-md border transition-transform hover:scale-105 ${
                          selected
                            ? 'scale-105 border-white/80 ring-2 ring-[var(--aftloz-accent)]'
                            : 'border-white/[0.08] opacity-85'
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
                    className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-md border border-zinc-200/80 bg-white px-2 text-[11px] font-semibold text-zinc-700 hover:border-[var(--aftloz-accent-border)] dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-200"
                  >
                    {coverUploading ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <ImageIcon className="h-3 w-3" />
                    )}
                    <span>{coverUrl ? 'Replace' : 'Upload'}</span>
                  </label>
                </div>
              </div>
            </div>
          </div>

          <div>
            <label
              htmlFor="track-genre-select"
              className="flex items-center gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              <Tag className="aftloz-accent-text h-3.5 w-3.5" aria-hidden="true" />
              <span>Genre</span>
            </label>

            <select
              id="track-genre-select"
              disabled={isPublishing || cooldown.isBlocked}
              value={genreChoice}
              onChange={(e) => {
                const nextVal = e.target.value;
                setGenreChoice(nextVal);
                if (nextVal !== '__other__') setCustomGenre('');
              }}
              className="mt-1.5 min-h-[42px] w-full rounded-xl border border-zinc-200/80 bg-zinc-50 px-3 text-sm text-zinc-900 focus:border-[var(--aftloz-accent)] focus:outline-none disabled:opacity-60 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-100"
            >
              <option value={UNDETERMINED_GENRE}>No genre (optional)</option>
              {approvedGenres.map((genre) => (
                <option key={genre} value={genre}>
                  {genre}
                </option>
              ))}
              <option value="__other__">
                {isOwner ? 'Custom genre...' : 'Request a genre...'}
              </option>
            </select>

            {genreChoice === '__other__' ? (
              <div className="mt-2">
                <input
                  type="text"
                  maxLength={40}
                  disabled={isPublishing || cooldown.isBlocked}
                  value={customGenre}
                  onChange={(e) => setCustomGenre(e.target.value)}
                  placeholder="Suggest a genre"
                  className="min-h-[40px] w-full rounded-xl border border-[var(--aftloz-accent-border)] bg-zinc-50 px-3.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[var(--aftloz-accent)] focus:outline-none dark:bg-[var(--aftloz-bg)] dark:text-zinc-100"
                />
                {!isOwner ? (
                  <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                    Publishes without genre tag until approved.
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label
                htmlFor="track-description"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                Notes (optional)
              </label>
              <span className="font-mono text-[10px] tabular-nums text-zinc-400">
                {description.length}/400
              </span>
            </div>
            <textarea
              id="track-description"
              rows={2}
              maxLength={400}
              disabled={isPublishing || cooldown.isBlocked}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="BPM, vibe, or looking to trade..."
              className="mt-1.5 w-full rounded-xl border border-zinc-200/80 bg-zinc-50 px-3.5 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[var(--aftloz-accent)] focus:outline-none disabled:opacity-60 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-100 dark:placeholder:text-[#a1a1aa]"
            />
          </div>

          <label className="flex min-h-[42px] cursor-pointer items-center gap-2.5 rounded-xl border border-zinc-200/80 bg-zinc-50 px-3 py-2 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)]">
            <span className="relative flex h-4 w-4 shrink-0 items-center justify-center">
              <input
                type="checkbox"
                checked={rightsConfirmed}
                disabled={isPublishing || cooldown.isBlocked}
                onChange={(e) => setRightsConfirmed(e.target.checked)}
                className="peer sr-only"
              />
              <span className="flex h-4 w-4 items-center justify-center rounded border border-zinc-300 bg-white transition-colors peer-checked:border-[var(--aftloz-accent)] peer-checked:bg-[var(--aftloz-accent)] dark:border-zinc-700 dark:bg-zinc-900">
                {rightsConfirmed ? (
                  <Check className="h-3 w-3 text-[#09090B]" strokeWidth={3} />
                ) : null}
              </span>
            </span>
            <span className="text-xs text-zinc-700 dark:text-zinc-300">
              I own or have permission to share this demo.
            </span>
          </label>

          {bgUploadState === 'uploading' || isPublishing || failedStep ? (
            <div className="rounded-xl border border-zinc-200/80 bg-zinc-50 p-2.5 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)]">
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
                      className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-[10px] font-semibold ${
                        isFailed
                          ? 'border-[#B87A70]/50 bg-[#B87A70]/10 text-[#B87A70]'
                          : isDone
                            ? 'border-[#8BA695]/40 bg-[#8BA695]/10 text-[#5F7C6A] dark:text-[#A9C2B2]'
                            : isCurrent
                              ? 'aftloz-accent-soft'
                              : 'border-zinc-200/70 bg-white text-zinc-400 dark:border-white/[0.06] dark:bg-[var(--aftloz-surface)] dark:text-[#a1a1aa]'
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
              className="rounded-xl border border-[#B87A70]/50 bg-[#B87A70]/10 p-3 text-[#8C5249] dark:text-[#D19E95]"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B87A70]" />
                  <p className="select-all break-all font-mono text-xs font-medium leading-relaxed">
                    {formError}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyError()}
                  className="inline-flex min-h-[30px] shrink-0 items-center gap-1 rounded-lg border border-[#B87A70]/40 bg-white/80 px-2 text-[11px] font-semibold text-[#8C5249] dark:bg-zinc-900 dark:text-[#D19E95]"
                >
                  {copiedError ? (
                    <>
                      <Check className="h-3 w-3" />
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
          ) : null}

          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="min-w-0 truncate text-[11px] text-zinc-500 dark:text-zinc-400">
              {!isPublishing && !cooldown.isBlocked && !isTimedOut
                ? !hasValidSource
                  ? sourceMode === 'link'
                    ? 'Paste a valid link first'
                    : `Choose ${mediaType === 'video' ? 'a video' : 'an audio'} file`
                  : !title.trim()
                    ? 'Add a title'
                    : !hasValidGenreChoice
                      ? 'Enter a genre name'
                      : !rightsConfirmed
                        ? 'Confirm permission above'
                        : 'Ready to publish'
                : ''}
            </span>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={handleClose}
                disabled={isPublishing || coverUploading}
                className="min-h-[42px] rounded-xl px-4 text-sm font-medium text-zinc-600 hover:bg-zinc-100 disabled:opacity-40 dark:text-zinc-400 dark:hover:bg-white/[0.06]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!canSubmit}
                className="aftloz-touch aftloz-accent-bg inline-flex min-h-[42px] items-center gap-2 rounded-xl px-5 text-sm font-bold transition-all hover:brightness-105 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45"
              >
                {isPublishing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>
                      {activeStep
                        ? getStepLabel(activeStep, uploadProgress)
                        : `Publishing ${uploadProgress}%`}
                    </span>
                  </>
                ) : cooldown.isBlocked ? (
                  <span>Wait {formatCooldown(cooldown.remainingSeconds)}</span>
                ) : (
                  <span>{failedStep ? 'Retry Publish' : 'Publish Demo'}</span>
                )}
              </button>
            </div>
          </div>
        </form>
        )}
      </motion.div>
    </div>
  );
}
