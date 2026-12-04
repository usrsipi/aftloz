import {
  ArrowLeftRight,
  CheckCircle2,
  FileAudio,
  FileVideo,
  Loader2,
  Scissors,
  Send,
  ShieldCheck,
  UploadCloud,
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
import {formatAudioTime, formatFileSize} from '../../lib/formatters';
import {getDisplayName} from '../../lib/profileDisplay';
import {
  AUDIO_EXTENSION_REGEX,
  buildAutoTitleFromFilename,
  MIN_FULL_MEDIA_SECONDS,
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
  TrackWithDetails,
} from '../../types/database';
import {AudioTrimStudio} from '../tradez/AudioTrimStudio';
import {VideoTrimStudio} from '../tradez/VideoTrimStudio';

interface TradeOfferModalProps {
  isOpen: boolean;
  targetTrack: TrackWithDetails | null;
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
  targetBountyId = null,
  userId,
  provider,
  isOwnerActor = false,
  isTimedOut = false,
  onClose,
  onTradeSent,
}: TradeOfferModalProps) {
  const {showError, showSuccess, upsertProgressToast, dismissToast} = useToast();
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
        setMyDemos(list);
        if (list.length > 0) {
          setSelectedTrackId(list[0].id);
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

  if (!isOpen || !targetTrack || !userId || !provider) return null;

  const startBackgroundFullAudioUpload = async (
    file: File,
    epoch: number,
  ): Promise<CloudinaryUploadResult | null> => {
    try {
      const signed = await uploadService.fetchSignedUploadPayload();
      const uploaded = await uploadService.uploadMediaToCloudinary(file, signed);
      if (uploadEpochRef.current === epoch) {
        setFullAsset(uploaded);
      }
      return uploaded;
    } catch {
      return null;
    }
  };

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
      if (localDur !== null && localDur < MIN_FULL_MEDIA_SECONDS) {
        showError(
          'Full track too short',
          `Full tracks must be at least ${MIN_FULL_MEDIA_SECONDS}s (${formatAudioTime(localDur)} detected) before selecting a 15s–20s offer snippet.`,
        );
        if (fileInputRef.current) fileInputRef.current.value = '';
        return;
      }

      uploadEpochRef.current += 1;
      const epoch = uploadEpochRef.current;
      setUploadMediaType(detected);
      setFullDuration(localDur);
      setFullAsset(null);
      setTrimmedAsset(null);
      if (!uploadTitle.trim()) {
        setUploadTitle(buildAutoTitleFromFilename(file.name));
      }

      if (detected === 'audio') {
        fullUploadPromiseRef.current = startBackgroundFullAudioUpload(file, epoch);
        setCropAudioFile(file);
        setCropAudioDur(localDur);
        setCropVideoFile(null);
      } else {
        fullUploadPromiseRef.current = null;
        setCropVideoFile(file);
        setCropVideoDur(localDur);
        setCropAudioFile(null);
      }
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

    const recipientProvider = (targetTrack.provider ??
      targetTrack.profile?.provider ??
      'google') as AuthProviderType;

    let offeredTrackId: string | null = null;
    let offeredAudioUrl: string | null = null;
    let fullMediaUrl: string | null = null;
    let fullCloudinaryPublicId: string | null = null;
    let fullDurationSeconds: number | null = null;
    let offeredTitle = '';
    let offeredMediaType: MediaType = 'audio';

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
    } else if (mode === 'upload') {
      if (!uploadFile && !trimmedAsset) {
        showError('Select a file', 'Pick your full track (0:30+) and trim a 15–20s snippet.');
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

    const toastId = mode === 'upload' ? 'trade-offer-upload' : null;
    setSubmitting(true);
    try {
      if (mode === 'upload') {
        if (uploadMediaType === 'video') {
          if (!trimmedAsset || !fullAsset) {
            throw new Error('Finish selecting your 15–20s video snippet first.');
          }
          offeredAudioUrl = trimmedAsset.secure_url;
          fullMediaUrl = fullAsset.secure_url;
          fullCloudinaryPublicId = fullAsset.public_id;
          fullDurationSeconds = fullDuration ?? fullAsset.duration ?? null;
        } else if (uploadFile) {
          setUploadProgress(10);
          upsertProgressToast(toastId, 'Uploading 15–20s snippet...', 'Signing upload', 10);
          const [signed, resolvedFull] = await Promise.all([
            uploadService.fetchSignedUploadPayload(),
            fullAsset
              ? Promise.resolve(fullAsset)
              : (fullUploadPromiseRef.current ??
                startBackgroundFullAudioUpload(uploadFile, uploadEpochRef.current)),
          ]);
          const uploadedSnippet = await uploadService.uploadMediaToCloudinary(
            uploadFile,
            signed,
            (pct) => {
              setUploadProgress(pct);
              upsertProgressToast(
                toastId,
                'Uploading 15–20s snippet...',
                `${pct}% uploaded`,
                pct,
              );
            },
          );
          offeredAudioUrl = uploadedSnippet.secure_url;
          if (resolvedFull) {
            fullMediaUrl = resolvedFull.secure_url;
            fullCloudinaryPublicId = resolvedFull.public_id;
            fullDurationSeconds = fullDuration ?? resolvedFull.duration ?? null;
          }
          if (toastId) dismissToast(toastId);
        }
      }

      const resolvedTargetTrackId = targetBountyId
        ? targetTrack.id || null
        : targetTrack.id;

      await tradeService.createTradeOffer({
        senderId: userId,
        senderProvider: provider,
        recipientId: targetTrack.user_id,
        recipientProvider,
        targetTrackId: resolvedTargetTrackId,
        targetBountyId: targetBountyId ?? null,
        targetTrackTitle: targetTrack.title,
        targetMediaType: targetTrack.media_type,
        offeredTrackId,
        offeredAudioUrl,
        fullMediaUrl,
        fullCloudinaryPublicId,
        fullDurationSeconds,
        offeredTitle: parsed.data.offeredTitle,
        offeredMediaType,
        isOwnerActor,
      });

      showSuccess(
        'Trade request sent!',
        `Waiting for ${getDisplayName(targetTrack.profile)} to accept your trade.`,
      );
      onTradeSent?.();
      onClose();
    } catch (err) {
      if (toastId) dismissToast(toastId);
      showError('Trade request failed', err);
    } finally {
      setSubmitting(false);
      setUploadProgress(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="trade-offer-title"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl border border-zinc-200 bg-white p-5 shadow-2xl sm:max-w-lg sm:rounded-2xl sm:p-6 dark:border-white/[0.1] dark:bg-[#100e14]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="aftloz-accent-soft flex h-10 w-10 items-center justify-center rounded-xl border">
              <ArrowLeftRight className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="trade-offer-title"
                className="font-display text-base font-extrabold text-zinc-900 dark:text-white"
              >
                Send Trade Request
              </h2>
              <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">
                For{' '}
                <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                  {targetTrack.title}
                </span>{' '}
                by {getDisplayName(targetTrack.profile)}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close trade modal"
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/[0.08] dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-1.5 rounded-xl border border-zinc-200 bg-zinc-100 p-1 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)]">
          <button
            type="button"
            onClick={() => setMode('request_only')}
            className={`min-h-[40px] rounded-lg px-2 text-xs font-bold transition-all ${
              mode === 'request_only'
                ? 'bg-white text-zinc-900 shadow-sm dark:bg-[var(--aftloz-surface)] dark:text-[var(--aftloz-accent)]'
                : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
            }`}
          >
            Trade Request
          </button>
          <button
            type="button"
            onClick={() => setMode('library')}
            className={`min-h-[40px] rounded-lg px-2 text-xs font-bold transition-all ${
              mode === 'library'
                ? 'bg-white text-zinc-900 shadow-sm dark:bg-[var(--aftloz-surface)] dark:text-white'
                : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
            }`}
          >
            My Demos ({myDemos.length})
          </button>
          <button
            type="button"
            onClick={() => setMode('upload')}
            className={`min-h-[40px] rounded-lg px-2 text-xs font-bold transition-all ${
              mode === 'upload'
                ? 'bg-white text-zinc-900 shadow-sm dark:bg-[var(--aftloz-surface)] dark:text-white'
                : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
            }`}
          >
            Upload New
          </button>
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
              <div className="aftloz-accent-soft rounded-xl border p-3.5">
                <p className="text-xs font-bold text-zinc-900 dark:text-white">
                  Open a private trade room
                </p>
                <p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                  When accepted, enter a shared room to preview 15–20s snippets, approve
                  2/2, and unlock both full-length tracks automatically.
                </p>
              </div>
            ) : mode === 'library' ? (
              <div>
                {loadingLibrary ? (
                  <div className="flex items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 p-4 text-xs text-zinc-500 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)]">
                    <Loader2 className="aftloz-accent-text h-4 w-4 animate-spin" />
                    <span>Loading your audio &amp; video demos...</span>
                  </div>
                ) : myDemos.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-zinc-300 bg-zinc-50 p-4 text-center dark:border-white/[0.1] dark:bg-[var(--aftloz-bg)]">
                    <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                      You don&apos;t have any posted demos yet.
                    </p>
                    <button
                      type="button"
                      onClick={() => setMode('upload')}
                      className="aftloz-accent-bg mt-2.5 min-h-[38px] rounded-lg px-3.5 text-xs font-extrabold"
                    >
                      Upload a Track Instead
                    </button>
                  </div>
                ) : (
                  <div className="max-h-52 space-y-2 overflow-y-auto pr-1">
                    {myDemos.map((t) => {
                      const selected = selectedTrackId === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setSelectedTrackId(t.id)}
                          className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-all ${
                            selected
                              ? 'aftloz-accent-soft'
                              : 'border-zinc-200 bg-zinc-50 hover:border-zinc-300 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:hover:border-white/[0.14]'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            {t.media_type === 'video' ? (
                              <FileVideo
                                className={`h-4 w-4 shrink-0 ${
                                  selected ? 'aftloz-accent-text' : 'text-zinc-400'
                                }`}
                              />
                            ) : (
                              <FileAudio
                                className={`h-4 w-4 shrink-0 ${
                                  selected ? 'aftloz-accent-text' : 'text-zinc-400'
                                }`}
                              />
                            )}
                            <div className="min-w-0">
                              <p className="truncate text-xs font-bold text-zinc-900 dark:text-white">
                                {t.title}
                              </p>
                              <p className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                                {t.media_type === 'video' ? 'Video' : 'Audio'} · {t.genre}
                              </p>
                            </div>
                          </div>
                          {selected ? (
                            <CheckCircle2 className="aftloz-accent-text h-4 w-4 shrink-0" />
                          ) : null}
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
                    className="flex min-h-[84px] cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-zinc-300 bg-zinc-50 p-4 text-center transition-colors hover:border-[var(--aftloz-accent)] dark:border-white/[0.12] dark:bg-[var(--aftloz-bg)]"
                  >
                    {uploadFile ? (
                      <>
                        <Scissors className="aftloz-accent-text h-5 w-5" />
                        <p className="mt-1.5 max-w-full truncate text-xs font-bold text-zinc-900 dark:text-white">
                          {uploadFile.name}
                        </p>
                        <p className="mt-0.5 flex items-center gap-1.5 font-mono text-[11px] text-emerald-600 dark:text-emerald-400">
                          <ShieldCheck className="h-3.5 w-3.5" />
                          <span>
                            {snippetDuration ? `${Math.round(snippetDuration)}s snippet` : 'Snippet'} ready ·
                            Full track sealed ({formatFileSize(uploadFile.size)})
                          </span>
                        </p>
                      </>
                    ) : (
                      <>
                        <UploadCloud className="aftloz-accent-text h-5 w-5" />
                        <p className="mt-1.5 text-xs font-bold text-zinc-800 dark:text-zinc-200">
                          Pick full audio or video (min 0:30 · max 35 MB)
                        </p>
                        <p className="text-[11px] text-zinc-500">
                          You&apos;ll select a 15–20s preview snippet. Full file unlocks on 2/2 agreement.
                        </p>
                      </>
                    )}
                  </label>
                </div>

                <div>
                  <label
                    htmlFor="trade-upload-title"
                    className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
                  >
                    Demo Title
                  </label>
                  <input
                    id="trade-upload-title"
                    type="text"
                    maxLength={120}
                    value={uploadTitle}
                    onChange={(e) => setUploadTitle(e.target.value)}
                    placeholder="Auto-filled from file name..."
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-sm text-zinc-900 focus:border-[var(--aftloz-accent)] focus:outline-none dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-100"
                  />
                </div>

                {uploadProgress !== null ? (
                  <div className="aftloz-accent-soft rounded-xl border p-3">
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span>Uploading offer snippet...</span>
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
              className="aftloz-accent-bg flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-extrabold hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              <span>{submitting ? 'Sending Request...' : 'Send Trade Request'}</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
