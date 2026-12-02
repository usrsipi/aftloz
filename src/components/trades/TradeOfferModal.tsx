import {
  ArrowLeftRight,
  CheckCircle2,
  FileAudio,
  Loader2,
  Send,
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
import {tradeOfferSchema} from '../../lib/validation';
import {tradeService} from '../../services/tradeService';
import {tradezService} from '../../services/tradezService';
import {uploadService} from '../../services/uploadService';
import type {
  AuthProviderType,
  TrackWithDetails,
} from '../../types/database';

interface TradeOfferModalProps {
  isOpen: boolean;
  targetTrack: TrackWithDetails | null;
  userId: string | null;
  provider: AuthProviderType | null;
  isOwnerActor?: boolean;
  onClose: () => void;
  onTradeSent?: () => void;
}

type OfferSource = 'library' | 'upload';

export function TradeOfferModal({
  isOpen,
  targetTrack,
  userId,
  provider,
  isOwnerActor = false,
  onClose,
  onTradeSent,
}: TradeOfferModalProps) {
  const {showError, showSuccess, upsertProgressToast, dismissToast} = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [source, setSource] = useState<OfferSource>('library');
  const [myAudioTracks, setMyAudioTracks] = useState<TrackWithDetails[]>([]);
  const [loadingLibrary, setLoadingLibrary] = useState(false);
  const [selectedTrackId, setSelectedTrackId] = useState<string>('');

  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);

  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen || !userId || !provider) return;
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
        const audioOnly = list.filter((t) => t.media_type === 'audio');
        setMyAudioTracks(audioOnly);
        if (audioOnly.length > 0) {
          setSource('library');
          setSelectedTrackId(audioOnly[0].id);
        } else {
          setSource('upload');
        }
      })
      .catch(() => {
        if (!cancelled) setSource('upload');
      })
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
    const validation = uploadService.validateAudioFile(file);
    if (!validation.valid) {
      showError('Invalid audio file', validation.error);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    setUploadFile(file);
    if (!uploadTitle.trim()) {
      setUploadTitle(file.name.replace(/\.[^.]+$/, '').slice(0, 80));
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const recipientProvider = (targetTrack.provider ??
      targetTrack.profile?.provider ??
      'google') as AuthProviderType;

    let offeredTrackId: string | null = null;
    let offeredAudioUrl = '';
    let offeredTitle = '';

    if (source === 'library') {
      const chosen = myAudioTracks.find((t) => t.id === selectedTrackId);
      if (!chosen) {
        showError('Select a track', 'Choose one of your audio demos or upload a track.');
        return;
      }
      offeredTrackId = chosen.id;
      offeredAudioUrl = chosen.audio_url;
      offeredTitle = chosen.title;
    } else {
      if (!uploadFile) {
        showError('Select an audio file', 'Pick an audio file to offer.');
        return;
      }
      offeredTitle = uploadTitle.trim();
    }

    const parsed = tradeOfferSchema.safeParse({
      offeredTitle,
      message,
    });
    if (!parsed.success) {
      showError(
        'Check offer details',
        parsed.error.issues[0]?.message ?? 'Invalid offer details.',
      );
      return;
    }

    const toastId = source === 'upload' ? 'trade-audio-upload' : null;
    setSubmitting(true);
    try {
      if (source === 'upload' && uploadFile) {
        setUploadProgress(5);
        upsertProgressToast(toastId, 'Uploading trade track...', 'Signing upload', 5);
        const signed = await uploadService.fetchSignedUploadPayload();
        const uploaded = await uploadService.uploadMediaToCloudinary(
          uploadFile,
          signed,
          (pct) => {
            setUploadProgress(pct);
            upsertProgressToast(
              toastId,
              'Uploading trade track...',
              `${pct}% uploaded`,
              pct,
            );
          },
        );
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
        offeredTrackId,
        offeredAudioUrl,
        offeredTitle: parsed.data.offeredTitle,
        message: parsed.data.message,
        isOwnerActor,
      });

      showSuccess(
        'Trade offer sent',
        `Offered "${parsed.data.offeredTitle}" for "${targetTrack.title}".`,
      );
      onTradeSent?.();
      onClose();
    } catch (err) {
      if (toastId) dismissToast(toastId);
      showError('Trade failed', err);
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
              <ArrowLeftRight className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="trade-offer-title"
                className="font-display text-base font-extrabold text-zinc-900 dark:text-white"
              >
                Offer a Trade
              </h2>
              <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">
                For <span className="font-semibold text-zinc-800 dark:text-zinc-200">{targetTrack.title}</span> by {getDisplayName(targetTrack.profile)}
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

        <div className="mt-4 grid grid-cols-2 gap-1.5 rounded-xl border border-zinc-200 bg-zinc-100 p-1 dark:border-zinc-800 dark:bg-[#090a0f]">
          <button
            type="button"
            onClick={() => setSource('library')}
            className={`min-h-[40px] rounded-lg px-3 text-xs font-bold transition-all ${
              source === 'library'
                ? 'bg-white text-zinc-900 shadow-sm dark:bg-[#161a24] dark:text-white'
                : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
            }`}
          >
            My Audio Demos ({myAudioTracks.length})
          </button>
          <button
            type="button"
            onClick={() => setSource('upload')}
            className={`min-h-[40px] rounded-lg px-3 text-xs font-bold transition-all ${
              source === 'upload'
                ? 'bg-white text-zinc-900 shadow-sm dark:bg-[#161a24] dark:text-white'
                : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
            }`}
          >
            Upload Track
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {source === 'library' ? (
            <div>
              {loadingLibrary ? (
                <div className="flex items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 p-4 text-xs text-zinc-500 dark:border-zinc-800 dark:bg-[#090a0f]">
                  <Loader2 className="h-4 w-4 animate-spin text-[#00F0FF]" />
                  <span>Loading your audio demos...</span>
                </div>
              ) : myAudioTracks.length === 0 ? (
                <div className="rounded-xl border border-dashed border-zinc-300 bg-zinc-50 p-4 text-center dark:border-zinc-700 dark:bg-[#090a0f]">
                  <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    You don&apos;t have any uploaded audio demos yet.
                  </p>
                  <button
                    type="button"
                    onClick={() => setSource('upload')}
                    className="mt-2.5 min-h-[38px] rounded-lg bg-[#00F0FF] px-3.5 text-xs font-extrabold text-[#05080d]"
                  >
                    Upload a Track Instead
                  </button>
                </div>
              ) : (
                <div className="max-h-52 space-y-2 overflow-y-auto pr-1">
                  {myAudioTracks.map((t) => {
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
                          <FileAudio
                            className={`h-4 w-4 shrink-0 ${
                              selected ? 'text-[#00F0FF]' : 'text-zinc-400'
                            }`}
                          />
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold text-zinc-900 dark:text-white">
                              {t.title}
                            </p>
                            <p className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                              {t.genre}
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
                  id="trade-audio-file"
                  type="file"
                  accept="audio/*,.mp3,.m4a,.wav,.aac,.ogg,.flac,.opus"
                  onChange={handleFileChange}
                  disabled={submitting}
                  className="sr-only"
                />
                <label
                  htmlFor="trade-audio-file"
                  className="flex min-h-[82px] cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-zinc-300 bg-zinc-50 p-4 text-center transition-colors hover:border-[#00F0FF] dark:border-zinc-700 dark:bg-[#090a0f]"
                >
                  <UploadCloud className="h-5 w-5 text-[#00F0FF]" />
                  {uploadFile ? (
                    <>
                      <p className="mt-1.5 max-w-full truncate text-xs font-bold text-zinc-900 dark:text-white">
                        {uploadFile.name}
                      </p>
                      <p className="font-mono text-[11px] text-zinc-500">
                        {formatFileSize(uploadFile.size)}
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="mt-1.5 text-xs font-bold text-zinc-800 dark:text-zinc-200">
                        Pick an audio file (.mp3, .m4a, .wav, .aac, .ogg)
                      </p>
                      <p className="text-[11px] text-zinc-500">Max 35 MB</p>
                    </>
                  )}
                </label>
              </div>

              <div>
                <label
                  htmlFor="trade-upload-title"
                  className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
                >
                  Track Title <span className="text-[#FF4D5A]">*</span>
                </label>
                <input
                  id="trade-upload-title"
                  type="text"
                  maxLength={120}
                  value={uploadTitle}
                  onChange={(e) => setUploadTitle(e.target.value)}
                  placeholder="Name your track..."
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-sm text-zinc-900 focus:border-[#00F0FF] focus:outline-none dark:border-zinc-800 dark:bg-[#090a0f] dark:text-zinc-100"
                />
              </div>

              {uploadProgress !== null ? (
                <div className="rounded-xl border border-[#00F0FF]/35 bg-[#00F0FF]/10 p-3">
                  <div className="flex items-center justify-between text-xs font-bold text-cyan-800 dark:text-[#00F0FF]">
                    <span>Uploading audio...</span>
                    <span className="font-mono">{uploadProgress}%</span>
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
              Note <span className="font-normal text-zinc-400">(optional)</span>
            </label>
            <textarea
              id="trade-note"
              rows={2}
              maxLength={400}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Any details for the trade..."
              className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#00F0FF] focus:outline-none dark:border-zinc-800 dark:bg-[#090a0f] dark:text-zinc-100"
            />
          </div>

          <button
            type="submit"
            disabled={
              submitting ||
              (source === 'library' && (!selectedTrackId || myAudioTracks.length === 0)) ||
              (source === 'upload' && !uploadFile)
            }
            className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#00F0FF] px-4 text-sm font-extrabold text-[#05080d] hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            <span>{submitting ? 'Sending Offer...' : 'Send Trade Offer'}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
