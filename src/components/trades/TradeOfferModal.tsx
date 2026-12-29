import {
  ArrowLeftRight,
  CheckCircle2,
  Disc3,
  FileVideo,
  Loader2,
  Scissors,
  Send,
  ShieldCheck,
  UploadCloud,
  X,
} from 'lucide-react';
import {motion} from 'motion/react';
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import {useToast} from '../../context/ToastContext';
import {buildVideoPosterUrl} from '../../lib/cloudinaryUrl';
import {parseExternalEmbedUrl} from '../../lib/embedMedia';
import {formatFileSize} from '../../lib/formatters';
import {getDisplayName} from '../../lib/profileDisplay';
import {
  AUDIO_EXTENSION_REGEX,
  buildAutoTitleFromFilename,
  isSafeHttpUrl,
  MAX_SNIPPET_SECONDS,
  tradeOfferSchema,
  VIDEO_EXTENSION_REGEX,
} from '../../lib/validation';
import {tradeService} from '../../services/tradeService';
import {tradezService} from '../../services/tradezService';
import {uploadService} from '../../services/uploadService';
import type {
  AuthProviderType,
  CloudinaryUploadResult,
  MediaType,
  ProfileSummary,
  TrackWithDetails,
} from '../../types/database';
import {TikTokLogoIcon, YouTubeBrandIcon} from '../layout/ProviderBadge';
import {AudioTrimStudio} from '../tradez/AudioTrimStudio';
import {VideoTrimStudio} from '../tradez/VideoTrimStudio';

interface TradeOfferModalProps {
  isOpen: boolean;
  targetTrack: TrackWithDetails | null;
  targetProfile?: ProfileSummary | null;
  targetBountyId?: string | null;
  userId: string | null;
  provider: AuthProviderType | null;
  isOwnerActor?: boolean;
  isTimedOut?: boolean;
  onClose: () => void;
  onTradeSent?: () => void;
}

type OfferAttachMode = 'request_only' | 'library' | 'upload';

function detectMediaType(file: File): MediaType | null {
  const mime = (file.type ?? '').trim().toLowerCase();
  const name = (file.name ?? '').trim();
  if (VIDEO_EXTENSION_REGEX.test(name) || mime.startsWith('video/')) {
    if (/\.m4a$/i.test(name)) return 'audio';
    return 'video';
  }
  if (AUDIO_EXTENSION_REGEX.test(name) || mime.startsWith('audio/')) {
    return 'audio';
  }
  return null;
}

export function TradeOfferModal({
  isOpen,
  targetTrack,
  targetProfile = null,
  targetBountyId = null,
  userId,
  provider,
  isOwnerActor = false,
  isTimedOut = false,
  onClose,
  onTradeSent,
}: TradeOfferModalProps) {
  const {showError, showSuccess} = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadEpochRef = useRef(0);
  const fullUploadPromiseRef = useRef<Promise<CloudinaryUploadResult | null> | null>(
    null,
  );

  const [mode, setMode] = useState<OfferAttachMode>('request_only');
  const [myDemos, setMyDemos] = useState<TrackWithDetails[]>([]);
  const [loadingLibrary, setLoadingLibrary] = useState(false);
  const [selectedTrackId, setSelectedTrackId] = useState<string>('');

  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadMediaType, setUploadMediaType] = useState<MediaType>('audio');
  const [uploadTitle, setUploadTitle] = useState('');
  const [snippetDuration, setSnippetDuration] = useState<number | null>(null);
  const [fullDuration, setFullDuration] = useState<number | null>(null);
  const [fullAsset, setFullAsset] = useState<CloudinaryUploadResult | null>(null);
  const [trimmedAsset, setTrimmedAsset] = useState<CloudinaryUploadResult | null>(null);
  const [cropAudioFile, setCropAudioFile] = useState<File | null>(null);
  const [cropAudioDur, setCropAudioDur] = useState<number | null>(null);
  const [cropVideoFile, setCropVideoFile] = useState<File | null>(null);
  const [cropVideoDur, setCropVideoDur] = useState<number | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const resetUploadState = () => {
    uploadEpochRef.current += 1;
    fullUploadPromiseRef.current = null;
    setUploadFile(null);
    setUploadTitle('');
    setSnippetDuration(null);
    setFullDuration(null);
    setFullAsset(null);
    setTrimmedAsset(null);
    setCropAudioFile(null);
    setCropAudioDur(null);
    setCropVideoFile(null);
    setCropVideoDur(null);
    setUploadProgress(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  useEffect(() => {
    if (!isOpen || !userId || !provider) return;
    setMode('request_only');
    resetUploadState();
    setSelectedTrackId('');

    let cancelled = false;
    setLoadingLibrary(true);
    void tradezService
      .fetchUserTracks(userId, userId, provider, provider)
      .then((list) => {
        if (cancelled) return;
        const tradeable = list.filter((t) => t.media_type !== 'spotify');
        setMyDemos(tradeable);
        if (tradeable.length > 0) {
          setSelectedTrackId(tradeable[0].id);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoadingLibrary(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, userId, provider]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, submitting, onClose]);

  const resolvedRecipientProfile = targetTrack?.profile ?? targetProfile ?? null;
  const resolvedRecipientId = targetTrack?.user_id ?? targetProfile?.id ?? null;
  const resolvedRecipientProvider = (targetTrack?.provider ??
    targetTrack?.profile?.provider ??
    targetProfile?.provider ??
    'google') as AuthProviderType;
  const resolvedTargetLabel =
    targetTrack?.title ||
    (resolvedRecipientProfile
      ? `Direct trade with ${getDisplayName(resolvedRecipientProfile)}`
      : 'Direct Trade');

  if (!isOpen || !resolvedRecipientId || !userId || !provider) return null;

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const detected = detectMediaType(file);
    if (!detected) {
      showError(
        'Unsupported file',
        'Choose an audio (.mp3, .m4a, .wav, .aac, .ogg) or video (.mp4, .mov, .webm) file.',
      );
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    const validation =
      detected === 'video'
        ? uploadService.validateVideoFile(file)
        : uploadService.validateAudioFile(file);
    if (!validation.valid) {
      showError('Invalid file', validation.error);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    try {
      await uploadService.verifyFileReadable(file);
      const localDur = await uploadService.extractDurationSeconds(file, detected);

      uploadEpochRef.current += 1;
      setUploadMediaType(detected);
      setFullDuration(localDur);
      setFullAsset(null);
      setTrimmedAsset(null);
      fullUploadPromiseRef.current = null;
      if (!uploadTitle.trim()) {
        setUploadTitle(buildAutoTitleFromFilename(file.name));
      }

      const needsTrim = localDur !== null && localDur > MAX_SNIPPET_SECONDS + 0.5;
      if (needsTrim) {
        if (detected === 'audio') {
          setCropAudioFile(file);
          setCropAudioDur(localDur);
          setCropVideoFile(null);
        } else {
          setCropVideoFile(file);
          setCropVideoDur(localDur);
          setCropAudioFile(null);
        }
        return;
      }

      setCropAudioFile(null);
      setCropVideoFile(null);
      setUploadFile(file);
      setSnippetDuration(localDur);
    } catch (err) {
      showError('Could not read file', err);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (isTimedOut && !isOwnerActor) {
      showError('Timed out', 'You are currently muted and cannot send trade requests.');
      return;
    }

    const recipientProvider = resolvedRecipientProvider;

    let offeredTrackId: string | null = null;
    let offeredAudioUrl: string | null = null;
    let offeredDurationSeconds: number | null = null;
    let offeredTitle = '';
    let offeredMediaType: MediaType | null = null;

    if (mode === 'library') {
      const chosen = myDemos.find((t) => t.id === selectedTrackId);
      if (!chosen) {
        showError('Select a demo', 'Choose one of your audio or video demos.');
        return;
      }
      offeredTrackId = chosen.id;
      offeredAudioUrl = chosen.audio_url;
      offeredTitle = chosen.title;
      offeredMediaType = chosen.media_type;
      offeredDurationSeconds = chosen.duration_seconds;
    } else if (mode === 'upload') {
      if (!uploadFile && !trimmedAsset) {
        showError('Select a file', 'Pick a short demo or trim a 15–20s sample.');
        return;
      }
      offeredTitle =
        uploadTitle.trim() ||
        (uploadFile ? buildAutoTitleFromFilename(uploadFile.name) : 'Demo Offer');
      offeredMediaType = uploadMediaType;
    }

    const parsed = tradeOfferSchema.safeParse({
      offeredTitle,
      message: '',
    });
    if (!parsed.success) {
      showError(
        'Check request details',
        parsed.error.issues[0]?.message ?? 'Invalid request details.',
      );
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'upload') {
        if (uploadMediaType === 'video' && trimmedAsset) {
          offeredAudioUrl = trimmedAsset.secure_url;
          offeredDurationSeconds = snippetDuration ?? trimmedAsset.duration ?? null;
        } else if (uploadFile) {
          setUploadProgress(10);
          const signed = await uploadService.fetchSignedUploadPayload();
          const uploadedSnippet = await uploadService.uploadMediaToCloudinary(
            uploadFile,
            signed,
            (pct) => {
              setUploadProgress(pct);
            },
          );
          offeredAudioUrl = uploadedSnippet.secure_url;
          offeredDurationSeconds =
            snippetDuration ??
            (typeof uploadedSnippet.duration === 'number'
              ? Math.round(uploadedSnippet.duration * 10) / 10
              : null);
        }
      }

      const resolvedTargetTrackId = targetTrack
        ? targetBountyId
          ? targetTrack.id || null
          : targetTrack.id
        : null;

      await tradeService.createTradeOffer({
        senderId: userId,
        senderProvider: provider,
        recipientId: resolvedRecipientId,
        recipientProvider,
        targetTrackId: resolvedTargetTrackId,
        targetBountyId: targetBountyId ?? null,
        targetTrackTitle: resolvedTargetLabel,
        targetMediaType: targetTrack?.media_type ?? 'audio',
        offeredTrackId,
        offeredAudioUrl,
        offeredDurationSeconds,
        offeredTitle: parsed.data.offeredTitle,
        offeredMediaType,
        isOwnerActor,
      });

      showSuccess(
        'Trade request sent',
        `Waiting for ${getDisplayName(resolvedRecipientProfile)} to accept.`,
      );
      onTradeSent?.();
      onClose();
    } catch (err) {
      showError('Trade request failed', err);
    } finally {
      setSubmitting(false);
      setUploadProgress(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="trade-offer-title"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <motion.div
        initial={{opacity: 0, y: 16, scale: 0.98}}
        animate={{opacity: 1, y: 0, scale: 1}}
        transition={{duration: 0.2, ease: [0.16, 1, 0.3, 1]}}
        className="aftloz-card max-h-[92vh] w-full overflow-y-auto rounded-t-3xl border border-zinc-200/80 p-5 shadow-2xl sm:max-w-lg sm:rounded-2xl sm:p-6 dark:border-white/[0.08]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="aftloz-accent-soft flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border">
              <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="trade-offer-title"
                className="font-display text-base font-bold tracking-tight text-zinc-900 dark:text-white"
              >
                Send Trade Request
              </h2>
              <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">
                {resolvedTargetLabel} · {getDisplayName(resolvedRecipientProfile)}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close trade modal"
            className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/[0.06] dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-1 rounded-xl border border-zinc-200/80 bg-zinc-100 p-1 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)]">
          {(
            [
              {id: 'request_only', label: 'Request'},
              {id: 'library', label: `Demos (${myDemos.length})`},
              {id: 'upload', label: 'Upload'},
            ] as const
          ).map((tab) => {
            const active = mode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMode(tab.id)}
                className={`relative min-h-[38px] rounded-lg px-2 text-xs font-semibold transition-colors ${
                  active
                    ? 'text-zinc-900 dark:text-white'
                    : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                }`}
              >
                {active ? (
                  <motion.span
                    layoutId="trade-offer-mode-pill"
                    transition={{type: 'spring', stiffness: 440, damping: 32}}
                    className="pointer-events-none absolute inset-0 rounded-lg bg-white shadow-sm dark:bg-[var(--aftloz-surface)]"
                  />
                ) : null}
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>

        {mode === 'upload' && cropAudioFile ? (
          <div className="mt-4">
            <AudioTrimStudio
              file={cropAudioFile}
              fallbackDuration={cropAudioDur}
              headingLabel="Select 15s – 20s Offer Snippet"
              onCancel={() => {
                resetUploadState();
              }}
              onConfirmTrim={(trimmedFile, durSec, origName) => {
                setCropAudioFile(null);
                setCropAudioDur(null);
                setUploadFile(trimmedFile);
                setSnippetDuration(durSec);
                if (!uploadTitle.trim()) {
                  setUploadTitle(buildAutoTitleFromFilename(origName));
                }
              }}
            />
          </div>
        ) : mode === 'upload' && cropVideoFile ? (
          <div className="mt-4">
            <VideoTrimStudio
              file={cropVideoFile}
              fallbackDuration={cropVideoDur}
              headingLabel="Select 15s – 20s Offer Snippet"
              onCancel={() => {
                resetUploadState();
              }}
              onConfirmTrim={({
                fullUrl,
                trimmedUrl,
                publicId,
                bytes,
                durationSeconds,
                originalFilename,
              }) => {
                const sourceFile = cropVideoFile;
                setCropVideoFile(null);
                setCropVideoDur(null);
                setUploadFile(sourceFile);
                setSnippetDuration(durationSeconds);
                setFullAsset({
                  secure_url: fullUrl,
                  public_id: publicId,
                  bytes,
                  duration: fullDuration ?? undefined,
                });
                setTrimmedAsset({
                  secure_url: trimmedUrl,
                  public_id: publicId,
                  bytes,
                  duration: durationSeconds,
                });
                if (!uploadTitle.trim()) {
                  setUploadTitle(buildAutoTitleFromFilename(originalFilename));
                }
              }}
            />
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            {mode === 'request_only' ? (
              <div className="rounded-xl border border-zinc-200/80 bg-zinc-50 p-3.5 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)]">
                <p className="text-xs font-semibold text-zinc-900 dark:text-white">
                  Private Vault Trade
                </p>
                <p className="mt-1 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                  Preview samples, lock full tracks, verify 5s slices, and unlock mutually.
                </p>
              </div>
            ) : mode === 'library' ? (
              <div>
                {loadingLibrary ? (
                  <div className="flex items-center gap-2 rounded-xl border border-zinc-200/80 bg-zinc-50 p-4 text-xs text-zinc-500 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)]">
                    <Loader2 className="aftloz-accent-text h-4 w-4 animate-spin" />
                    <span>Loading your demos...</span>
                  </div>
                ) : myDemos.length === 0 ? (
                  <div className="rounded-xl border border-zinc-200/80 bg-zinc-50 p-4 text-center dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)]">
                    <p className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                      No posted demos yet.
                    </p>
                    <button
                      type="button"
                      onClick={() => setMode('upload')}
                      className="aftloz-accent-bg mt-2.5 min-h-[36px] rounded-lg px-3.5 text-xs font-bold"
                    >
                      Upload a demo
                    </button>
                  </div>
                ) : (
                  <div className="grid max-h-60 grid-cols-2 gap-2.5 overflow-y-auto pr-1">
                    {myDemos.map((t) => {
                      const selected = selectedTrackId === t.id;
                      const parsedEmbed = parseExternalEmbedUrl(t.audio_url);
                      const thumbUrl =
                        (t.cover_url && isSafeHttpUrl(t.cover_url) ? t.cover_url : null) ??
                        (parsedEmbed?.thumbnailUrl && isSafeHttpUrl(parsedEmbed.thumbnailUrl)
                          ? parsedEmbed.thumbnailUrl
                          : null) ??
                        (t.media_type === 'video' && isSafeHttpUrl(t.audio_url)
                          ? buildVideoPosterUrl(t.audio_url)
                          : null);
                      const isTikTok =
                        t.media_type === 'tiktok' || parsedEmbed?.provider === 'tiktok';
                      const isYouTube =
                        t.media_type === 'youtube' ||
                        parsedEmbed?.provider === 'youtube';
                      const typeLabel = isTikTok
                        ? 'TikTok'
                        : isYouTube
                          ? 'YouTube'
                          : t.media_type === 'video'
                            ? 'Video'
                            : 'Audio';

                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setSelectedTrackId(t.id)}
                          className={`group flex flex-col overflow-hidden rounded-xl border text-left transition-all ${
                            selected
                              ? 'aftloz-accent-soft border-[var(--aftloz-accent)] ring-1 ring-[var(--aftloz-accent)]/40'
                              : 'border-zinc-200/80 bg-zinc-50 hover:border-zinc-300 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:hover:border-white/[0.16]'
                          }`}
                        >
                          <div className="relative aspect-[16/9] w-full overflow-hidden bg-zinc-900">
                            {thumbUrl ? (
                              <img
                                src={thumbUrl}
                                alt={t.title}
                                loading="lazy"
                                className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-zinc-800 via-zinc-900 to-black">
                                {isTikTok ? (
                                  <TikTokLogoIcon className="h-6 w-6" />
                                ) : isYouTube ? (
                                  <YouTubeBrandIcon className="h-6 w-6 text-red-500" />
                                ) : t.media_type === 'video' ? (
                                  <FileVideo className="h-6 w-6 text-[#DFCFAF]" />
                                ) : (
                                  <Disc3 className="aftloz-accent-text h-6 w-6 opacity-85" />
                                )}
                              </div>
                            )}
                            <span className="absolute left-1.5 top-1.5 inline-flex items-center gap-1 rounded bg-black/75 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white backdrop-blur-sm">
                              {isTikTok ? (
                                <TikTokLogoIcon className="h-2.5 w-2.5" />
                              ) : isYouTube ? (
                                <YouTubeBrandIcon className="h-2.5 w-2.5 text-red-400" />
                              ) : null}
                              <span>{typeLabel}</span>
                            </span>
                            {selected ? (
                              <span className="aftloz-accent-bg absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full shadow">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                              </span>
                            ) : null}
                          </div>
                          <div className="min-w-0 p-2">
                            <p className="truncate text-xs font-bold text-zinc-900 dark:text-white">
                              {t.title}
                            </p>
                            <p className="mt-0.5 truncate font-mono text-[10px] text-zinc-500 dark:text-zinc-400">
                              {t.genre}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <input
                    ref={fileInputRef}
                    id="trade-media-file"
                    type="file"
                    accept="audio/*,video/*,.mp3,.m4a,.wav,.aac,.ogg,.flac,.opus,.mp4,.mov,.webm,.m4v"
                    onChange={(e) => void handleFileChange(e)}
                    disabled={submitting}
                    className="sr-only"
                  />
                  <label
                    htmlFor="trade-media-file"
                    className="flex min-h-[64px] cursor-pointer items-center gap-3 rounded-xl border border-zinc-200/80 bg-zinc-50 px-3.5 py-2.5 transition-colors hover:border-[var(--aftloz-accent-border)] dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)]"
                  >
                    {uploadFile ? (
                      <>
                        <div className="aftloz-accent-soft flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border">
                          <Scissors className="h-4 w-4" />
                        </div>
                        <div className="min-w-0 flex-1 text-left">
                          <p className="truncate text-xs font-semibold text-zinc-900 dark:text-white">
                            {uploadFile.name}
                          </p>
                          <p className="mt-0.5 flex items-center gap-1.5 font-mono text-[11px] text-[#5F7C6A] dark:text-[#A9C2B2]">
                            <ShieldCheck className="h-3 w-3" />
                            <span>
                              {snippetDuration ? `${Math.round(snippetDuration)}s` : 'Demo'} · {formatFileSize(uploadFile.size)}
                            </span>
                          </p>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="aftloz-accent-soft flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border">
                          <UploadCloud className="h-4 w-4" />
                        </div>
                        <div className="min-w-0 flex-1 text-left">
                          <p className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                            Choose audio or video demo
                          </p>
                          <p className="text-[11px] text-zinc-500">
                            ≤20s or trim longer · max 35 MB
                          </p>
                        </div>
                      </>
                    )}
                  </label>
                </div>

                <div>
                  <label
                    htmlFor="trade-upload-title"
                    className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Demo Title
                  </label>
                  <input
                    id="trade-upload-title"
                    type="text"
                    maxLength={120}
                    value={uploadTitle}
                    onChange={(e) => setUploadTitle(e.target.value)}
                    placeholder="Title"
                    className="mt-1.5 min-h-[42px] w-full rounded-xl border border-zinc-200/80 bg-zinc-50 px-3.5 text-sm text-zinc-900 focus:border-[var(--aftloz-accent)] focus:outline-none dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-100"
                  />
                </div>

                {uploadProgress !== null ? (
                  <div className="aftloz-accent-soft rounded-xl border p-2.5">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span>Uploading demo...</span>
                      <span className="font-mono tabular-nums">{uploadProgress}%</span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                      <div
                        className="aftloz-accent-bg h-full transition-[width] duration-150"
                        style={{width: `${uploadProgress}%`}}
                      />
                    </div>
                  </div>
                ) : null}
              </div>
            )}

            <button
              type="submit"
              disabled={
                submitting ||
                (isTimedOut && !isOwnerActor) ||
                (mode === 'library' && (!selectedTrackId || myDemos.length === 0)) ||
                (mode === 'upload' && !uploadFile && !trimmedAsset)
              }
              className="aftloz-accent-bg flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              <span>{submitting ? 'Sending...' : 'Send Trade Request'}</span>
            </button>
          </form>
        )}
      </motion.div>
    </div>
  );
}
