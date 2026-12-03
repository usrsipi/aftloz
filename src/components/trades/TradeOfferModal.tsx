import {
  CheckCircle2,
  EyeOff,
  FileAudio,
  FileVideo,
  Loader2,
  Send,
  Swords,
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
import {formatFileSize} from '../../lib/formatters';
import {getDisplayName} from '../../lib/profileDisplay';
import {
  AUDIO_EXTENSION_REGEX,
  buildAutoTitleFromFilename,
  MAX_AUDIO_DURATION_SECONDS,
  MAX_VIDEO_DURATION_SECONDS,
  tradeOfferSchema,
  VIDEO_EXTENSION_REGEX,
} from '../../lib/validation';
import {tradeService} from '../../services/tradeService';
import {tradezService} from '../../services/tradezService';
import {uploadService} from '../../services/uploadService';
import type {
  AuthProviderType,
  MediaType,
  TrackWithDetails,
} from '../../types/database';

interface TradeOfferModalProps {
  isOpen: boolean;
  targetTrack: TrackWithDetails | null;
  userId: string | null;
  provider: AuthProviderType | null;
  isOwnerActor?: boolean;
  isTimedOut?: boolean;
  onClose: () => void;
  onTradeSent?: () => void;
}

type OfferAttachMode = 'duel_only' | 'library' | 'upload';

function detectMediaType(file: File): MediaType | null {
  const mime = (file.type ?? '').trim().toLowerCase();
  const name = (file.name ?? '').trim();
  if (VIDEO_EXTENSION_REGEX.test(name) || mime.startsWith('video/')) {
    // Handle Android .m4a sometimes typed as video/mp4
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
  userId,
  provider,
  isOwnerActor = false,
  isTimedOut = false,
  onClose,
  onTradeSent,
}: TradeOfferModalProps) {
  const {showError, showSuccess, upsertProgressToast, dismissToast} = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [mode, setMode] = useState<OfferAttachMode>('duel_only');
  const [myDemos, setMyDemos] = useState<TrackWithDetails[]>([]);
  const [loadingLibrary, setLoadingLibrary] = useState(false);
  const [selectedTrackId, setSelectedTrackId] = useState<string>('');

  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadMediaType, setUploadMediaType] = useState<MediaType>('audio');
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);

  const [isMysteryTrade, setIsMysteryTrade] = useState(false);
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen || !userId || !provider) return;
    setMode('duel_only');
    setIsMysteryTrade(false);
    setMessage('');
    setUploadFile(null);
    setUploadTitle('');
    setUploadProgress(null);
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

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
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

    setUploadMediaType(detected);
    setUploadFile(file);
    if (!uploadTitle.trim()) {
      setUploadTitle(buildAutoTitleFromFilename(file.name));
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
      if (!uploadFile) {
        showError('Select a file', 'Pick an audio or video demo file to attach.');
        return;
      }
      offeredTitle = uploadTitle.trim() || buildAutoTitleFromFilename(uploadFile.name);
      offeredMediaType = uploadMediaType;
    }

    const parsed = tradeOfferSchema.safeParse({
      offeredTitle,
      message,
    });
    if (!parsed.success) {
      showError(
        'Check request details',
        parsed.error.issues[0]?.message ?? 'Invalid request details.',
      );
      return;
    }

    const toastId = mode === 'upload' ? 'trade-duel-upload' : null;
    setSubmitting(true);
    try {
      if (mode === 'upload' && uploadFile) {
        await uploadService.verifyFileReadable(uploadFile);
        const localDur = await uploadService.extractDurationSeconds(
          uploadFile,
          uploadMediaType,
        );
        const maxDur =
          uploadMediaType === 'video'
            ? MAX_VIDEO_DURATION_SECONDS
            : MAX_AUDIO_DURATION_SECONDS;
        if (localDur !== null && localDur > maxDur + 0.5) {
          throw new Error(
            `${uploadMediaType === 'video' ? 'Video' : 'Audio'} demos must be 1:00 or shorter.`,
          );
        }

        setUploadProgress(5);
        upsertProgressToast(toastId, 'Uploading offer demo...', 'Signing upload', 5);
        const signed = await uploadService.fetchSignedUploadPayload();
        const uploaded = await uploadService.uploadMediaToCloudinary(
          uploadFile,
          signed,
          (pct) => {
            setUploadProgress(pct);
            upsertProgressToast(
              toastId,
              'Uploading offer demo...',
              `${pct}% uploaded`,
              pct,
            );
          },
        );
        if (
          typeof uploaded.duration === 'number' &&
          uploaded.duration > maxDur + 0.5
        ) {
          throw new Error('Demo exceeds the 1:00 maximum duration limit.');
        }
        offeredAudioUrl = uploaded.secure_url;
        if (toastId) dismissToast(toastId);
      }

      await tradeService.createTradeOffer({
        senderId: userId,
        senderProvider: provider,
        recipientId: targetTrack.user_id,
        recipientProvider,
        targetTrackId: targetTrack.id,
        targetTrackTitle: targetTrack.title,
        targetMediaType: targetTrack.media_type,
        offeredTrackId,
        offeredAudioUrl,
        offeredTitle: parsed.data.offeredTitle,
        offeredMediaType,
        isMysteryTrade,
        message: parsed.data.message,
        isOwnerActor,
      });

      showSuccess(
        '1v1 Trade Duel requested!',
        `Waiting for ${getDisplayName(targetTrack.profile)} to accept and open the arena.`,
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
        className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl border border-zinc-200 bg-white p-5 shadow-2xl sm:max-w-lg sm:rounded-2xl sm:p-6 dark:border-[#1f2432] dark:bg-[#11141c]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#00F0FF]/40 bg-[#00F0FF]/12 text-cyan-700 dark:text-[#00F0FF]">
              <Swords className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="trade-offer-title"
                className="font-display text-base font-extrabold text-zinc-900 dark:text-white"
              >
                Request 1v1 Trade Duel
              </h2>
              <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">
                For{' '}
                <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                  {targetTrack.title}
                </span>{' '}
                ({targetTrack.media_type === 'video' ? 'Video' : 'Audio'}) by{' '}
                {getDisplayName(targetTrack.profile)}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close trade modal"
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-1.5 rounded-xl border border-zinc-200 bg-zinc-100 p-1 dark:border-zinc-800 dark:bg-[#090a0f]">
          <button
            type="button"
            onClick={() => setMode('duel_only')}
            className={`min-h-[40px] rounded-lg px-2 text-xs font-bold transition-all ${
              mode === 'duel_only'
                ? 'bg-white text-zinc-900 shadow-sm dark:bg-[#161a24] dark:text-[#00F0FF]'
                : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
            }`}
          >
            Duel Invite
          </button>
          <button
            type="button"
            onClick={() => setMode('library')}
            className={`min-h-[40px] rounded-lg px-2 text-xs font-bold transition-all ${
              mode === 'library'
                ? 'bg-white text-zinc-900 shadow-sm dark:bg-[#161a24] dark:text-white'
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
                ? 'bg-white text-zinc-900 shadow-sm dark:bg-[#161a24] dark:text-white'
                : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
            }`}
          >
            Upload File
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {mode === 'duel_only' ? (
            <div className="rounded-xl border border-[#00F0FF]/35 bg-[#00F0FF]/8 p-3.5">
              <p className="text-xs font-bold text-zinc-900 dark:text-white">
                Open a private 1v1 Trade Arena
              </p>
              <p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                When accepted, you&apos;ll both enter a live 1v1 Trade Duel with up to 5
                offer attempts, duel chat, and mutual Lock-In to unlock downloads.
              </p>
            </div>
          ) : mode === 'library' ? (
            <div>
              {loadingLibrary ? (
                <div className="flex items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 p-4 text-xs text-zinc-500 dark:border-zinc-800 dark:bg-[#090a0f]">
                  <Loader2 className="h-4 w-4 animate-spin text-[#00F0FF]" />
                  <span>Loading your audio & video demos...</span>
                </div>
              ) : myDemos.length === 0 ? (
                <div className="rounded-xl border border-dashed border-zinc-300 bg-zinc-50 p-4 text-center dark:border-zinc-700 dark:bg-[#090a0f]">
                  <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    You don&apos;t have any posted demos yet.
                  </p>
                  <button
                    type="button"
                    onClick={() => setMode('duel_only')}
                    className="mt-2.5 min-h-[38px] rounded-lg bg-[#00F0FF] px-3.5 text-xs font-extrabold text-[#05080d]"
                  >
                    Send Duel Invite Instead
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
                            ? 'border-[#00F0FF] bg-[#00F0FF]/10'
                            : 'border-zinc-200 bg-zinc-50 hover:border-zinc-300 dark:border-zinc-800 dark:bg-[#090a0f] dark:hover:border-zinc-700'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          {t.media_type === 'video' ? (
                            <FileVideo
                              className={`h-4 w-4 shrink-0 ${
                                selected ? 'text-[#FFB800]' : 'text-zinc-400'
                              }`}
                            />
                          ) : (
                            <FileAudio
                              className={`h-4 w-4 shrink-0 ${
                                selected ? 'text-[#00F0FF]' : 'text-zinc-400'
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
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#00F0FF]" />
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
                  onChange={handleFileChange}
                  disabled={submitting}
                  className="sr-only"
                />
                <label
                  htmlFor="trade-media-file"
                  className="flex min-h-[82px] cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-zinc-300 bg-zinc-50 p-4 text-center transition-colors hover:border-[#00F0FF] dark:border-zinc-700 dark:bg-[#090a0f]"
                >
                  <UploadCloud className="h-5 w-5 text-[#00F0FF]" />
                  {uploadFile ? (
                    <>
                      <p className="mt-1.5 max-w-full truncate text-xs font-bold text-zinc-900 dark:text-white">
                        {uploadFile.name}
                      </p>
                      <p className="font-mono text-[11px] text-zinc-500">
                        {uploadMediaType === 'video' ? 'Video' : 'Audio'} ·{' '}
                        {formatFileSize(uploadFile.size)}
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="mt-1.5 text-xs font-bold text-zinc-800 dark:text-zinc-200">
                        Pick an audio or video demo (max 1:00)
                      </p>
                      <p className="text-[11px] text-zinc-500">
                        MP3, M4A, WAV, MP4, MOV, WebM · Max 35 MB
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
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-sm text-zinc-900 focus:border-[#00F0FF] focus:outline-none dark:border-zinc-800 dark:bg-[#090a0f] dark:text-zinc-100"
                />
              </div>

              {uploadProgress !== null ? (
                <div className="rounded-xl border border-[#00F0FF]/35 bg-[#00F0FF]/10 p-3">
                  <div className="flex items-center justify-between text-xs font-bold text-cyan-800 dark:text-[#00F0FF]">
                    <span>Uploading offer...</span>
                    <span className="font-mono tabular-nums">{uploadProgress}%</span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                    <div
                      className="h-full bg-[#00F0FF] transition-[width] duration-150"
                      style={{width: `${uploadProgress}%`}}
                    />
                  </div>
                </div>
              ) : null}
            </div>
          )}

          <div>
            <label
              htmlFor="trade-note"
              className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
            >
              Message <span className="font-normal text-zinc-400">(optional)</span>
            </label>
            <textarea
              id="trade-note"
              rows={2}
              maxLength={400}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Say what you're looking to swap..."
              className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#00F0FF] focus:outline-none dark:border-zinc-800 dark:bg-[#090a0f] dark:text-zinc-100"
            />
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={isMysteryTrade}
            onClick={() => setIsMysteryTrade((prev) => !prev)}
            className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-all ${
              isMysteryTrade
                ? 'border-amber-500/50 bg-amber-500/12 text-amber-800 dark:text-amber-200'
                : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-300 dark:border-zinc-800 dark:bg-[#090a0f] dark:text-zinc-300'
            }`}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <EyeOff
                className={`h-4 w-4 shrink-0 ${
                  isMysteryTrade ? 'text-amber-500' : 'text-zinc-400'
                }`}
              />
              <div className="min-w-0">
                <p className="text-xs font-bold">Mystery / Blind Trade</p>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  10s Stage 1 preview until Vault Lock-In
                </p>
              </div>
            </div>
            <span
              className={`inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                isMysteryTrade ? 'bg-amber-500' : 'bg-zinc-300 dark:bg-zinc-700'
              }`}
            >
              <span
                className={`h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
                  isMysteryTrade ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </span>
          </button>

          <button
            type="submit"
            disabled={
              submitting ||
              (isTimedOut && !isOwnerActor) ||
              (mode === 'library' && (!selectedTrackId || myDemos.length === 0)) ||
              (mode === 'upload' && !uploadFile)
            }
            className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#00F0FF] px-4 text-sm font-extrabold text-[#05080d] hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            <span>
              {submitting ? 'Sending Duel Request...' : 'Send 1v1 Duel Request'}
            </span>
          </button>
        </form>
      </div>
    </div>
  );
}
