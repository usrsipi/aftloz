import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Download,
  FileAudio,
  FileVideo,
  Handshake,
  Loader2,
  Lock,
  MessageCircle,
  Send,
  ShieldCheck,
  Sparkles,
  Swords,
  Tag,
  Unlock,
  UploadCloud,
  X,
  XCircle,
} from 'lucide-react';
import {useReducedMotion} from 'motion/react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type FormEvent,
} from 'react';
import {useTheme} from '../../context/ThemeContext';
import {useToast} from '../../context/ToastContext';
import {formatFileSize, formatRelativeTime} from '../../lib/formatters';
import {getDisplayName} from '../../lib/profileDisplay';
import {
  AUDIO_EXTENSION_REGEX,
  buildAutoTitleFromFilename,
  MAX_AUDIO_DURATION_SECONDS,
  MAX_VIDEO_DURATION_SECONDS,
  VIDEO_EXTENSION_REGEX,
} from '../../lib/validation';
import {genreService} from '../../services/genreService';
import {downloadMediaFile, tradeService} from '../../services/tradeService';
import {tradezService} from '../../services/tradezService';
import {uploadService} from '../../services/uploadService';
import {
  DEFAULT_GENRES,
  UNDETERMINED_GENRE,
  type AuthProviderType,
  type MediaType,
  type TrackWithDetails,
  type TradeRoomWithDetails,
} from '../../types/database';
import {ProviderBadge} from '../layout/ProviderBadge';
import {UserAvatar} from '../layout/UserAvatar';
import {SuggestGenreModal} from '../tradez/SuggestGenreModal';

interface TradeDuelArenaProps {
  room: TradeRoomWithDetails;
  userId: string;
  provider: AuthProviderType;
  isOwnerActor?: boolean;
  onBack: () => void;
  onNavigateToProfile: (username: string) => void;
  onRoomUpdated: (room: TradeRoomWithDetails) => void;
  onTradeCompleted?: () => void;
}

const MAX_DUEL_OFFERS = 10;

const QUICK_CHAT_CHIPS = [
  '🔥 Fire',
  '🔊 Hard',
  'Swap?',
  'Send Another',
] as const;

const CONFETTI_BURSTS = [
  {tx: '-46px', ty: '-34px', rot: '-120deg', color: '#00F0FF', delay: '0s'},
  {tx: '44px', ty: '-38px', rot: '140deg', color: '#FFB800', delay: '0.18s'},
  {tx: '-24px', ty: '-48px', rot: '-85deg', color: '#34D399', delay: '0.32s'},
  {tx: '22px', ty: '-52px', rot: '95deg', color: '#C084FC', delay: '0.45s'},
  {tx: '-62px', ty: '-16px', rot: '-160deg', color: '#FFB800', delay: '0.25s'},
  {tx: '64px', ty: '-18px', rot: '165deg', color: '#00F0FF', delay: '0.52s'},
] as const;

function formatCountdown(expiresAtIso: string | null, nowMs: number): string | null {
  if (!expiresAtIso) return null;
  const diffMs = new Date(expiresAtIso).getTime() - nowMs;
  if (!Number.isFinite(diffMs)) return null;
  if (diffMs <= 0) return 'Expiring shortly';
  const totalSec = Math.floor(diffMs / 1000);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${hrs}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
  }
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}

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

export function TradeDuelArena({
  room: initialRoom,
  userId,
  provider,
  isOwnerActor = false,
  onBack,
  onNavigateToProfile,
  onRoomUpdated,
  onTradeCompleted,
}: TradeDuelArenaProps) {
  const prefersReducedMotion = useReducedMotion();
  const {activeThemeMeta} = useTheme();
  const {showError, showSuccess, upsertProgressToast, dismissToast} = useToast();

  const [room, setRoom] = useState<TradeRoomWithDetails>(initialRoom);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [mobilePane, setMobilePane] = useState<'stage' | 'chat'>('stage');
  const [seenMessageCount, setSeenMessageCount] = useState(
    initialRoom.messages.length,
  );

  const [offerSource, setOfferSource] = useState<'upload' | 'library'>('upload');
  const [myDemos, setMyDemos] = useState<TrackWithDetails[]>([]);
  const [loadingLibrary, setLoadingLibrary] = useState(false);
  const [selectedLibraryId, setSelectedLibraryId] = useState('');

  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadMediaType, setUploadMediaType] = useState<MediaType>('audio');
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [submittingOffer, setSubmittingOffer] = useState(false);

  const [reviewingOfferId, setReviewingOfferId] = useState<string | null>(null);
  const [lockBusy, setLockBusy] = useState(false);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);

  const [chatText, setChatText] = useState('');
  const [sendingChat, setSendingChat] = useState(false);

  const [approvedGenres, setApprovedGenres] = useState<string[]>([
    ...DEFAULT_GENRES,
  ]);
  const [suggestingGenreTrack, setSuggestingGenreTrack] =
    useState<TrackWithDetails | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const notifiedCompletedRef = useRef(initialRoom.status === 'completed');

  useEffect(() => {
    setRoom(initialRoom);
  }, [initialRoom]);

  useEffect(() => {
    void genreService
      .fetchApprovedGenres()
      .then((list) => {
        if (list.length > 0) setApprovedGenres(list);
      })
      .catch(() => undefined);
  }, []);

  const refreshRoom = useCallback(async () => {
    try {
      const fresh = await tradeService.fetchTradeRoomById(room.id);
      if (!fresh) return;
      setRoom(fresh);
      onRoomUpdated(fresh);
      if (fresh.status === 'completed' && !notifiedCompletedRef.current) {
        notifiedCompletedRef.current = true;
        onTradeCompleted?.();
      }
    } catch {
      // Non-fatal
    }
  }, [room.id, onRoomUpdated, onTradeCompleted]);

  useEffect(() => {
    return tradeService.subscribeToSingleRoomRealtime(room.id, () => {
      void refreshRoom();
    });
  }, [room.id, refreshRoom]);

  useEffect(() => {
    if (!room.expires_at) return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [room.expires_at]);

  useEffect(() => {
    if (mobilePane === 'chat') {
      setSeenMessageCount(room.messages.length);
    }
    chatEndRef.current?.scrollIntoView({behavior: 'smooth', block: 'nearest'});
  }, [room.messages.length, mobilePane]);

  const isRequester =
    room.requester_id === userId && room.requester_provider === provider;
  const isPostOwner =
    room.owner_id === userId && room.owner_provider === provider;

  useEffect(() => {
    if (!isRequester) return;
    let cancelled = false;
    setLoadingLibrary(true);
    void tradezService
      .fetchUserTracks(userId, userId, provider, provider)
      .then((list) => {
        if (cancelled) return;
        setMyDemos(list);
        if (list.length > 0) setSelectedLibraryId(list[0].id);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoadingLibrary(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isRequester, userId, provider]);

  const acceptedOffer = useMemo(
    () =>
      room.offers.find((o) => o.id === room.accepted_offer_id) ??
      room.offers.find((o) => o.status === 'accepted') ??
      null,
    [room.offers, room.accepted_offer_id],
  );

  const countdown = formatCountdown(room.expires_at, nowMs);
  const myLockedIn = isRequester ? room.requester_lock_in : room.owner_lock_in;
  const partnerLockedIn = isRequester ? room.owner_lock_in : room.requester_lock_in;
  const myCancelVote = isRequester ? room.requester_cancel : room.owner_cancel;
  const partnerCancelVote = isRequester ? room.owner_cancel : room.requester_cancel;
  const unreadMobileChat = Math.max(0, room.messages.length - seenMessageCount);
  const isTargetUndetermined =
    (room.targetTrack?.genre ?? UNDETERMINED_GENRE) === UNDETERMINED_GENRE;

  const handleOpenSuggestTargetGenre = () => {
    if (!room.targetTrack) return;
    setSuggestingGenreTrack({
      id: room.targetTrack.id,
      user_id: room.owner_id,
      provider: room.owner_provider,
      title: room.targetTrack.title,
      description: null,
      genre: room.targetTrack.genre || UNDETERMINED_GENRE,
      audio_url: room.targetTrack.audio_url,
      cloudinary_public_id: '',
      duration_seconds: room.targetTrack.duration_seconds,
      file_size_bytes: null,
      media_type: room.targetTrack.media_type,
      is_hidden: false,
      created_at: room.created_at,
      profile: room.ownerProfile
        ? {
            ...room.ownerProfile,
            bio: null,
          }
        : null,
      reactions: [],
      comments: [],
    });
  };

  const handleFileSelect = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const detected = detectMediaType(file);
    if (!detected) {
      showError(
        'Unsupported format',
        'Pick an audio (.mp3, .m4a, .wav, .aac, .ogg) or video (.mp4, .mov, .webm) file.',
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

  const handleSubmitOffer = async (e: FormEvent) => {
    e.preventDefault();
    if (
      submittingOffer ||
      room.status !== 'active' ||
      room.attempts_used >= MAX_DUEL_OFFERS
    ) {
      return;
    }

    const toastId = offerSource === 'upload' ? 'duel-offer-upload' : null;
    setSubmittingOffer(true);
    try {
      let mediaUrl = '';
      let publicId: string | null = null;
      let mediaType: MediaType = 'audio';
      let title = '';
      let durationSeconds: number | null = null;

      if (offerSource === 'library') {
        const chosen = myDemos.find((d) => d.id === selectedLibraryId);
        if (!chosen) {
          throw new Error('Select one of your posted demos.');
        }
        mediaUrl = chosen.audio_url;
        publicId = chosen.cloudinary_public_id;
        mediaType = chosen.media_type;
        title = chosen.title;
        durationSeconds = chosen.duration_seconds;
      } else {
        if (!uploadFile) {
          throw new Error('Choose an audio or video file first.');
        }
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
          throw new Error('Duel offer demos must be 1:00 or shorter.');
        }

        setUploadProgress(5);
        upsertProgressToast(toastId, 'Uploading duel offer...', 'Signing upload', 5);
        const signed = await uploadService.fetchSignedUploadPayload();
        const uploaded = await uploadService.uploadMediaToCloudinary(
          uploadFile,
          signed,
          (pct) => {
            setUploadProgress(pct);
            upsertProgressToast(
              toastId,
              'Uploading duel offer...',
              `${pct}% uploaded`,
              pct,
            );
          },
        );
        if (
          typeof uploaded.duration === 'number' &&
          uploaded.duration > maxDur + 0.5
        ) {
          throw new Error('Duel offer demo exceeds the 1:00 maximum duration.');
        }

        mediaUrl = uploaded.secure_url;
        publicId = uploaded.public_id;
        mediaType = uploadMediaType;
        title =
          uploadTitle.trim() ||
          buildAutoTitleFromFilename(uploadFile.name) ||
          'Duel Offer';
        durationSeconds =
          typeof uploaded.duration === 'number'
            ? Math.round(uploaded.duration * 10) / 10
            : localDur;
        if (toastId) dismissToast(toastId);
      }

      await tradeService.submitRoomOffer({
        roomId: room.id,
        senderId: userId,
        senderProvider: provider,
        ownerId: room.owner_id,
        ownerProvider: room.owner_provider,
        targetTrackId: room.target_track_id,
        targetTrackTitle: room.targetTrack?.title ?? 'Demo',
        title,
        mediaUrl,
        cloudinaryPublicId: publicId,
        mediaType,
        durationSeconds,
        isOwnerActor,
      });

      setUploadFile(null);
      setUploadTitle('');
      setUploadProgress(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      showSuccess(
        'Offer submitted!',
        `Attempt ${room.attempts_used + 1} / ${MAX_DUEL_OFFERS} sent.`,
      );
      await refreshRoom();
    } catch (err) {
      if (toastId) dismissToast(toastId);
      showError('Could not submit offer', err);
    } finally {
      setSubmittingOffer(false);
      setUploadProgress(null);
    }
  };

  const handleReviewOffer = async (
    offerId: string,
    offerTitle: string,
    decision: 'accepted' | 'rejected',
  ) => {
    setReviewingOfferId(offerId);
    try {
      await tradeService.reviewRoomOffer({
        roomId: room.id,
        offerId,
        decision,
        reviewerId: userId,
        reviewerProvider: provider,
        requesterId: room.requester_id,
        requesterProvider: room.requester_provider,
        targetTrackId: room.target_track_id,
        targetTrackTitle: room.targetTrack?.title ?? 'Demo',
        offerTitle,
        isOwnerActor,
      });
      showSuccess(
        decision === 'accepted' ? 'Offer selected!' : 'Offer rejected',
        decision === 'accepted'
          ? 'Both sides can now hit Lock In & Accept to seal the deal.'
          : undefined,
      );
      await refreshRoom();
    } catch (err) {
      showError('Could not review offer', err);
    } finally {
      setReviewingOfferId(null);
    }
  };

  const handleToggleLockIn = async () => {
    if (lockBusy || room.status !== 'active') return;
    setLockBusy(true);
    try {
      const updated = await tradeService.toggleRoomLockIn({
        room,
        userId,
        provider,
        lockIn: !myLockedIn,
        isOwnerActor,
      });
      if (updated.status === 'completed') {
        notifiedCompletedRef.current = true;
        showSuccess(
          'PLEASURE DOING BUSINESS!',
          'Downloads are unlocked for both demos.',
        );
        onTradeCompleted?.();
      } else {
        showSuccess(!myLockedIn ? 'Locked In!' : 'Lock-In removed');
      }
      await refreshRoom();
    } catch (err) {
      showError('Lock-In failed', err);
    } finally {
      setLockBusy(false);
    }
  };

  const handleToggleCancel = async () => {
    if (cancelBusy || room.status !== 'active') return;
    setCancelBusy(true);
    try {
      const updated = await tradeService.toggleRoomCancel({
        room,
        userId,
        provider,
        cancel: !myCancelVote,
      });
      if (updated.status === 'cancelled') {
        showSuccess(
          'Trade cancelled',
          'This duel room is scheduled for auto-cleanup.',
        );
      } else {
        showSuccess(
          !myCancelVote
            ? 'Walk-away requested (waiting for partner)'
            : 'Cancel vote withdrawn',
        );
      }
      await refreshRoom();
    } catch (err) {
      showError('Could not update cancel state', err);
    } finally {
      setCancelBusy(false);
    }
  };

  const sendMessageText = async (rawBody: string) => {
    const clean = rawBody.trim();
    if (sendingChat || !clean || room.status !== 'active') return;
    setSendingChat(true);
    try {
      await tradeService.sendRoomMessage({
        roomId: room.id,
        senderId: userId,
        senderProvider: provider,
        body: clean,
      });
      setChatText('');
      await refreshRoom();
    } catch (err) {
      showError('Could not send message', err);
    } finally {
      setSendingChat(false);
    }
  };

  const handleSendChat = async (e: FormEvent) => {
    e.preventDefault();
    await sendMessageText(chatText);
  };

  const handleDownload = async (
    key: string,
    url: string,
    title: string,
    mediaType: MediaType,
  ) => {
    setDownloadingKey(key);
    try {
      await downloadMediaFile(url, title, mediaType);
    } catch (err) {
      showError('Download failed', err);
    } finally {
      setDownloadingKey(null);
    }
  };

  return (
    <section aria-label="1v1 Trade Duel Arena" className="space-y-4">
      {/* Top Arena Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-white p-4 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs font-bold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-[#090a0f] dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back</span>
          </button>

          <div className="flex items-center gap-2.5">
            <div
              className="flex h-9 w-9 items-center justify-center rounded-xl border"
              style={{
                borderColor: `${activeThemeMeta.accentHex}66`,
                backgroundColor: `${activeThemeMeta.accentHex}1F`,
                color: activeThemeMeta.accentHex,
              }}
            >
              <Swords className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-display text-base font-extrabold text-zinc-900 dark:text-white">
                1v1 Trade Duel Arena
              </h2>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                {getDisplayName(room.requesterProfile)} vs{' '}
                {getDisplayName(room.ownerProfile)}
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {countdown ? (
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 font-mono text-[11px] font-bold tabular-nums text-amber-700 dark:text-[#FFB800]">
              <Clock className="h-3.5 w-3.5" />
              <span>Deletes in {countdown}</span>
            </span>
          ) : null}

          <span
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-extrabold uppercase tracking-wide ${
              room.status === 'completed'
                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                : room.status === 'cancelled'
                  ? 'border-[#FF4D5A]/50 bg-[#FF4D5A]/15 text-[#FF4D5A]'
                  : 'aftloz-accent-soft'
            }`}
          >
            {room.status === 'completed'
              ? 'Deal Sealed'
              : room.status === 'cancelled'
                ? 'Cancelled'
                : 'Active Duel'}
          </span>
        </div>
      </div>

      {/* Celebratory Deal Sealed Banner + SVG Confetti Burst */}
      {room.status === 'completed' ? (
        <div className="aftloz-duel-celebrate relative overflow-hidden rounded-2xl border border-emerald-400/55 bg-gradient-to-r from-[#00F0FF]/15 via-emerald-500/15 to-[#FFB800]/15 p-5 shadow-[0_0_40px_-10px_rgba(0,240,255,0.4)]">
          {!prefersReducedMotion ? (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-10 top-8"
            >
              {CONFETTI_BURSTS.map((piece, idx) => (
                <svg
                  key={idx}
                  viewBox="0 0 12 12"
                  className="aftloz-confetti-piece absolute h-3 w-3"
                  style={
                    {
                      '--tx': piece.tx,
                      '--ty': piece.ty,
                      '--rot': piece.rot,
                      animationDelay: piece.delay,
                      color: piece.color,
                    } as CSSProperties
                  }
                >
                  {idx % 2 === 0 ? (
                    <rect x="2" y="2" width="8" height="8" rx="2" fill="currentColor" />
                  ) : (
                    <polygon points="6,1 11,11 1,11" fill="currentColor" />
                  )}
                </svg>
              ))}
            </div>
          ) : null}

          <div className="relative z-10 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-emerald-400/60 bg-emerald-500/20 text-emerald-600 dark:text-emerald-300">
                <Handshake className="h-6 w-6" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <Sparkles className="h-4 w-4 text-[#FFB800]" />
                  <h3 className="font-display text-lg font-black tracking-tight text-zinc-900 dark:text-white">
                    PLEASURE DOING BUSINESS 🤝
                  </h3>
                </div>
                <p className="mt-0.5 text-xs font-medium text-zinc-700 dark:text-zinc-200">
                  Both creators locked in! Full downloads are unlocked below.
                  {countdown ? ` Room deletes in ${countdown}.` : ''}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {room.targetTrack?.audio_url ? (
                <button
                  type="button"
                  disabled={downloadingKey === 'duel:target'}
                  onClick={() =>
                    void handleDownload(
                      'duel:target',
                      room.targetTrack!.audio_url,
                      room.targetTrack!.title,
                      room.targetTrack!.media_type,
                    )
                  }
                  className="aftloz-accent-bg inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 text-xs font-extrabold hover:brightness-110 disabled:opacity-50"
                >
                  {downloadingKey === 'duel:target' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Download className="h-4 w-4" />
                  )}
                  <span>Download Target Demo</span>
                </button>
              ) : null}

              {acceptedOffer?.media_url ? (
                <button
                  type="button"
                  disabled={downloadingKey === 'duel:offer'}
                  onClick={() =>
                    void handleDownload(
                      'duel:offer',
                      acceptedOffer.media_url,
                      acceptedOffer.title,
                      acceptedOffer.media_type,
                    )
                  }
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-500 px-4 text-xs font-extrabold text-white hover:brightness-110 disabled:opacity-50"
                >
                  {downloadingKey === 'duel:offer' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Download className="h-4 w-4" />
                  )}
                  <span>Download Accepted Offer</span>
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {/* Mobile Instant Toggle: Duel Stage vs Live Chat */}
      <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-zinc-200 bg-zinc-100 p-1 lg:hidden dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]">
        <button
          type="button"
          onClick={() => setMobilePane('stage')}
          className={`flex min-h-[42px] items-center justify-center gap-2 rounded-xl text-xs font-bold transition-colors ${
            mobilePane === 'stage'
              ? 'bg-white text-zinc-900 shadow-sm dark:bg-[#090a0f] dark:text-white'
              : 'text-zinc-500 dark:text-zinc-400'
          }`}
        >
          <Swords className="h-4 w-4 text-[#00F0FF]" />
          <span>Duel Stage</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setMobilePane('chat');
            setSeenMessageCount(room.messages.length);
          }}
          className={`flex min-h-[42px] items-center justify-center gap-2 rounded-xl text-xs font-bold transition-colors ${
            mobilePane === 'chat'
              ? 'bg-white text-zinc-900 shadow-sm dark:bg-[#090a0f] dark:text-white'
              : 'text-zinc-500 dark:text-zinc-400'
          }`}
        >
          <MessageCircle className="h-4 w-4 text-[#FFB800]" />
          <span>Live Chat ({room.messages.length})</span>
          {unreadMobileChat > 0 && mobilePane !== 'chat' ? (
            <span className="h-2.5 w-2.5 rounded-full bg-[#FF4D5A]" />
          ) : null}
        </button>
      </div>

      {/* 2-Column Split Layout: ~65% VS Duel Stage | ~35% Live Duel Chat */}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.75fr)_minmax(310px,1fr)]">
        {/* LEFT (~65%): VS Duel Stage + Final Handshake */}
        <div
          className={`space-y-4 ${
            mobilePane === 'chat' ? 'hidden lg:block' : 'block'
          }`}
        >
          <div className="grid gap-4 md:grid-cols-2">
            {/* Post Owner Target Slot */}
            <div className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]">
              <div className="flex items-center justify-between gap-2">
                <span className="rounded-md border border-[#FFB800]/45 bg-[#FFB800]/12 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-800 dark:text-[#FFB800]">
                  Post Owner Slot
                </span>

                <span
                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-bold ${
                    room.owner_lock_in
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : room.owner_cancel
                        ? 'bg-[#FF4D5A]/15 text-[#FF4D5A]'
                        : 'bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400'
                  }`}
                >
                  {room.owner_lock_in ? (
                    <>
                      <Lock className="h-3 w-3" />
                      <span>Locked In</span>
                    </>
                  ) : room.owner_cancel ? (
                    <span>Requested Cancel</span>
                  ) : (
                    <>
                      <Unlock className="h-3 w-3" />
                      <span>Unlocked</span>
                    </>
                  )}
                </span>
              </div>

              <button
                type="button"
                onClick={() =>
                  room.ownerProfile?.username &&
                  onNavigateToProfile(room.ownerProfile.username)
                }
                className="mt-3 flex items-center gap-2.5 text-left hover:opacity-85"
              >
                <UserAvatar
                  username={room.ownerProfile?.username}
                  avatarUrl={room.ownerProfile?.avatar_url}
                  size="sm"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-bold text-zinc-900 dark:text-white">
                      {getDisplayName(room.ownerProfile)}
                    </span>
                    <ProviderBadge provider={room.ownerProfile?.provider} compact />
                  </div>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Target Demo Owner
                  </p>
                </div>
              </button>

              <div className="mt-4 rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 dark:border-zinc-800 dark:bg-[#090a0f]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    {room.targetTrack?.media_type === 'video' ? (
                      <FileVideo className="h-4 w-4 shrink-0 text-[#FFB800]" />
                    ) : (
                      <FileAudio className="h-4 w-4 shrink-0 text-[#00F0FF]" />
                    )}
                    <p className="truncate text-sm font-extrabold text-zinc-900 dark:text-white">
                      {room.targetTrack?.title ?? 'Target Demo'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {room.targetTrack?.genre ? (
                      <span className="shrink-0 rounded-md border border-zinc-200 bg-white px-2 py-0.5 text-[10px] font-bold text-zinc-600 dark:border-zinc-700 dark:bg-[#11141c] dark:text-zinc-300">
                        {room.targetTrack.genre}
                      </span>
                    ) : null}

                    {isTargetUndetermined && room.targetTrack ? (
                      <button
                        type="button"
                        onClick={handleOpenSuggestTargetGenre}
                        className="inline-flex items-center gap-1 rounded-md border border-[#FFB800]/50 bg-[#FFB800]/12 px-2 py-0.5 text-[10px] font-extrabold text-amber-800 transition-colors hover:bg-[#FFB800]/22 dark:text-[#FFB800]"
                      >
                        <Tag className="h-2.5 w-2.5" aria-hidden="true" />
                        <span>Tag / Request Genre</span>
                      </button>
                    ) : null}
                  </div>
                </div>

                {room.targetTrack?.audio_url ? (
                  room.targetTrack.media_type === 'video' ? (
                    <video
                      src={room.targetTrack.audio_url}
                      controls
                      controlsList={room.status === 'completed' ? undefined : 'nodownload'}
                      playsInline
                      preload="metadata"
                      className="mt-3 max-h-56 w-full rounded-xl bg-black"
                    />
                  ) : (
                    <audio
                      src={room.targetTrack.audio_url}
                      controls
                      controlsList={room.status === 'completed' ? undefined : 'nodownload'}
                      preload="metadata"
                      className="mt-3 h-10 w-full"
                    />
                  )
                ) : (
                  <p className="mt-2 text-xs text-zinc-500">Target media unavailable.</p>
                )}

                {room.status !== 'completed' ? (
                  <p className="mt-2 flex items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                    <Lock className="h-3 w-3 text-[#FFB800]" />
                    <span>Download unlocks when both creators Lock In.</span>
                  </p>
                ) : null}
              </div>
            </div>

            {/* Challenger Offer Slot (Max 10 Offers) */}
            <div className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="aftloz-accent-soft rounded-md border px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider">
                    Requester Slot
                  </span>
                  <span className="rounded-md bg-zinc-100 px-2 py-0.5 font-mono text-[11px] font-extrabold tabular-nums text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                    Offer {room.attempts_used} / {MAX_DUEL_OFFERS}
                  </span>
                </div>

                <span
                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-bold ${
                    room.requester_lock_in
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : room.requester_cancel
                        ? 'bg-[#FF4D5A]/15 text-[#FF4D5A]'
                        : 'bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400'
                  }`}
                >
                  {room.requester_lock_in ? (
                    <>
                      <Lock className="h-3 w-3" />
                      <span>Locked In</span>
                    </>
                  ) : room.requester_cancel ? (
                    <span>Requested Cancel</span>
                  ) : (
                    <>
                      <Unlock className="h-3 w-3" />
                      <span>Unlocked</span>
                    </>
                  )}
                </span>
              </div>

              <button
                type="button"
                onClick={() =>
                  room.requesterProfile?.username &&
                  onNavigateToProfile(room.requesterProfile.username)
                }
                className="mt-3 flex items-center gap-2.5 text-left hover:opacity-85"
              >
                <UserAvatar
                  username={room.requesterProfile?.username}
                  avatarUrl={room.requesterProfile?.avatar_url}
                  size="sm"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-bold text-zinc-900 dark:text-white">
                      {getDisplayName(room.requesterProfile)}
                    </span>
                    <ProviderBadge
                      provider={room.requesterProfile?.provider}
                      compact
                    />
                  </div>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Challenger ({Math.max(0, MAX_DUEL_OFFERS - room.attempts_used)}{' '}
                    offers left)
                  </p>
                </div>
              </button>

              {/* Submitted Offers List */}
              <div className="mt-4 max-h-[340px] space-y-2.5 overflow-y-auto pr-0.5">
                {room.offers.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-zinc-300 bg-zinc-50 p-4 text-center dark:border-zinc-700 dark:bg-[#090a0f]">
                    <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                      No offers dropped yet
                    </p>
                    <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                      {isRequester
                        ? `Upload an audio or video demo below (up to ${MAX_DUEL_OFFERS} offers).`
                        : 'Waiting for challenger to upload an offer demo.'}
                    </p>
                  </div>
                ) : (
                  room.offers.map((offer) => {
                    const isSelectedAccepted =
                      offer.id === room.accepted_offer_id ||
                      offer.status === 'accepted';
                    const reviewing = reviewingOfferId === offer.id;

                    return (
                      <div
                        key={offer.id}
                        className={`rounded-xl border p-3 ${
                          isSelectedAccepted
                            ? 'border-emerald-500/60 bg-emerald-500/8'
                            : offer.status === 'rejected'
                              ? 'border-zinc-200/70 bg-zinc-50/70 opacity-70 dark:border-zinc-800 dark:bg-[#090a0f]'
                              : 'border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-[#090a0f]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="rounded-md bg-zinc-200 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                              #{offer.attempt_number}
                            </span>
                            {offer.media_type === 'video' ? (
                              <FileVideo className="h-3.5 w-3.5 shrink-0 text-[#FFB800]" />
                            ) : (
                              <FileAudio className="h-3.5 w-3.5 shrink-0 text-[#00F0FF]" />
                            )}
                            <span className="truncate text-xs font-bold text-zinc-900 dark:text-white">
                              {offer.title}
                            </span>
                          </div>

                          <span
                            className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                              isSelectedAccepted
                                ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                                : offer.status === 'rejected'
                                  ? 'bg-[#FF4D5A]/15 text-[#FF4D5A]'
                                  : 'bg-amber-500/15 text-amber-700 dark:text-[#FFB800]'
                            }`}
                          >
                            {isSelectedAccepted ? 'Accepted' : offer.status}
                          </span>
                        </div>

                        {offer.media_type === 'video' ? (
                          <video
                            src={offer.media_url}
                            controls
                            controlsList={
                              room.status === 'completed' ? undefined : 'nodownload'
                            }
                            playsInline
                            preload="metadata"
                            className="mt-2.5 max-h-48 w-full rounded-lg bg-black"
                          />
                        ) : (
                          <audio
                            src={offer.media_url}
                            controls
                            controlsList={
                              room.status === 'completed' ? undefined : 'nodownload'
                            }
                            preload="metadata"
                            className="mt-2.5 h-9 w-full"
                          />
                        )}

                        {isPostOwner &&
                        room.status === 'active' &&
                        offer.status === 'pending' ? (
                          <div className="mt-2.5 flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={reviewing}
                              onClick={() =>
                                void handleReviewOffer(
                                  offer.id,
                                  offer.title,
                                  'accepted',
                                )
                              }
                              className="flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-3 text-xs font-extrabold text-white hover:brightness-110 disabled:opacity-50"
                            >
                              {reviewing ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Check className="h-3.5 w-3.5" />
                              )}
                              <span>Accept Offer</span>
                            </button>
                            <button
                              type="button"
                              disabled={reviewing}
                              onClick={() =>
                                void handleReviewOffer(
                                  offer.id,
                                  offer.title,
                                  'rejected',
                                )
                              }
                              className="flex min-h-[38px] items-center justify-center gap-1 rounded-lg border border-zinc-300 bg-white px-3 text-xs font-bold text-zinc-700 hover:border-[#FF4D5A]/50 hover:text-[#FF4D5A] disabled:opacity-50 dark:border-zinc-700 dark:bg-[#11141c] dark:text-zinc-200"
                            >
                              <X className="h-3.5 w-3.5" />
                              <span>Reject</span>
                            </button>
                          </div>
                        ) : null}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Requester New Offer Form */}
              {isRequester && room.status === 'active' ? (
                room.attempts_used >= MAX_DUEL_OFFERS ? (
                  <div className="mt-4 rounded-xl border border-[#FF4D5A]/35 bg-[#FF4D5A]/10 p-3 text-center text-xs font-bold text-[#FF4D5A]">
                    {MAX_DUEL_OFFERS} / {MAX_DUEL_OFFERS} offer attempts used.
                  </div>
                ) : (
                  <form
                    onSubmit={handleSubmitOffer}
                    className="mt-4 space-y-3 border-t border-zinc-200 pt-4 dark:border-zinc-800"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-zinc-900 dark:text-white">
                        Send Offer ({room.attempts_used + 1} / {MAX_DUEL_OFFERS})
                      </span>
                      <div className="inline-flex rounded-lg border border-zinc-200 bg-zinc-100 p-0.5 dark:border-zinc-800 dark:bg-[#090a0f]">
                        <button
                          type="button"
                          onClick={() => setOfferSource('upload')}
                          className={`rounded-md px-2.5 py-1 text-[11px] font-bold ${
                            offerSource === 'upload'
                              ? 'bg-white text-zinc-900 shadow-sm dark:bg-[#161a24] dark:text-white'
                              : 'text-zinc-500'
                          }`}
                        >
                          Upload
                        </button>
                        <button
                          type="button"
                          onClick={() => setOfferSource('library')}
                          className={`rounded-md px-2.5 py-1 text-[11px] font-bold ${
                            offerSource === 'library'
                              ? 'bg-white text-zinc-900 shadow-sm dark:bg-[#161a24] dark:text-white'
                              : 'text-zinc-500'
                          }`}
                        >
                          My Demos ({myDemos.length})
                        </button>
                      </div>
                    </div>

                    {offerSource === 'upload' ? (
                      <div className="space-y-2.5">
                        <input
                          ref={fileInputRef}
                          id={`duel-offer-file-${room.id}`}
                          type="file"
                          accept="audio/*,video/*,.mp3,.m4a,.wav,.aac,.ogg,.flac,.opus,.mp4,.mov,.webm,.m4v"
                          onChange={handleFileSelect}
                          disabled={submittingOffer}
                          className="sr-only"
                        />
                        <label
                          htmlFor={`duel-offer-file-${room.id}`}
                          className="flex min-h-[72px] cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-zinc-300 bg-zinc-50 p-3 text-center transition-colors hover:border-[#00F0FF] dark:border-zinc-700 dark:bg-[#090a0f]"
                        >
                          <UploadCloud className="h-4 w-4 text-[#00F0FF]" />
                          {uploadFile ? (
                            <p className="mt-1 max-w-full truncate text-xs font-bold text-zinc-900 dark:text-white">
                              {uploadFile.name} ({formatFileSize(uploadFile.size)})
                            </p>
                          ) : (
                            <p className="mt-1 text-xs font-bold text-zinc-700 dark:text-zinc-300">
                              Pick audio or video file (max 1:00 · 35 MB)
                            </p>
                          )}
                        </label>

                        <input
                          type="text"
                          maxLength={120}
                          value={uploadTitle}
                          onChange={(e) => setUploadTitle(e.target.value)}
                          placeholder="Offer title (auto-filled from file name)..."
                          className="min-h-[40px] w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs text-zinc-900 focus:border-[#00F0FF] focus:outline-none dark:border-zinc-800 dark:bg-[#090a0f] dark:text-zinc-100"
                        />

                        {uploadProgress !== null ? (
                          <div className="rounded-xl border border-[#00F0FF]/35 bg-[#00F0FF]/10 p-2.5">
                            <div className="flex items-center justify-between text-[11px] font-bold text-cyan-800 dark:text-[#00F0FF]">
                              <span>Uploading offer...</span>
                              <span className="font-mono tabular-nums">
                                {uploadProgress}%
                              </span>
                            </div>
                            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                              <div
                                className="h-full bg-[#00F0FF] transition-[width] duration-150"
                                style={{width: `${uploadProgress}%`}}
                              />
                            </div>
                          </div>
                        ) : null}
                      </div>
                    ) : loadingLibrary ? (
                      <div className="flex items-center gap-2 text-xs text-zinc-500">
                        <Loader2 className="h-4 w-4 animate-spin text-[#00F0FF]" />
                        <span>Loading demos...</span>
                      </div>
                    ) : myDemos.length === 0 ? (
                      <p className="text-xs text-zinc-500">
                        No posted demos yet. Switch to Upload above.
                      </p>
                    ) : (
                      <div className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
                        {myDemos.map((d) => {
                          const selected = selectedLibraryId === d.id;
                          return (
                            <button
                              key={d.id}
                              type="button"
                              onClick={() => setSelectedLibraryId(d.id)}
                              className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs ${
                                selected
                                  ? 'border-[#00F0FF] bg-[#00F0FF]/10'
                                  : 'border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-[#090a0f]'
                              }`}
                            >
                              <span className="truncate font-bold text-zinc-900 dark:text-white">
                                {d.title}
                              </span>
                              {selected ? (
                                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#00F0FF]" />
                              ) : null}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={
                        submittingOffer ||
                        (offerSource === 'upload' && !uploadFile) ||
                        (offerSource === 'library' && !selectedLibraryId)
                      }
                      className="aftloz-accent-bg flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl px-4 text-xs font-extrabold hover:brightness-110 disabled:opacity-50"
                    >
                      {submittingOffer ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Send className="h-4 w-4" />
                      )}
                      <span>
                        {submittingOffer
                          ? 'Submitting Offer...'
                          : 'Submit Offer to Arena'}
                      </span>
                    </button>
                  </form>
                )
              ) : null}
            </div>
          </div>

          {/* Mutual Lock-In / Walk Away Action Bar */}
          {room.status === 'active' ? (
            <div className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-zinc-900 dark:text-white">
                    <ShieldCheck className="h-4 w-4 text-[#00F0FF]" />
                    <span>Final Handshake</span>
                    <span className="rounded-md bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                      {(room.requester_lock_in ? 1 : 0) +
                        (room.owner_lock_in ? 1 : 0)}{' '}
                      / 2 Locked In
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    {!room.accepted_offer_id
                      ? 'Post Owner must accept an offer before either side can Lock In.'
                      : partnerLockedIn && !myLockedIn
                        ? 'Partner is Locked In! Hit Lock In & Accept to seal the deal.'
                        : myLockedIn && !partnerLockedIn
                          ? 'You are Locked In — waiting for your partner...'
                          : 'Both sides must Lock In to seal the trade and unlock downloads.'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={lockBusy || (!myLockedIn && !room.accepted_offer_id)}
                    onClick={() => void handleToggleLockIn()}
                    className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 text-xs font-extrabold transition-all disabled:cursor-not-allowed disabled:opacity-45 ${
                      myLockedIn
                        ? 'border border-emerald-400/60 bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                        : 'bg-gradient-to-r from-[#00F0FF] to-emerald-400 text-[#05080d] shadow-md shadow-[#00F0FF]/20 hover:brightness-110'
                    }`}
                  >
                    {lockBusy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Lock className="h-4 w-4" />
                    )}
                    <span>
                      {myLockedIn
                        ? 'Locked In (Undo)'
                        : 'Lock In & Accept'}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={cancelBusy}
                    onClick={() => void handleToggleCancel()}
                    className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-3.5 text-xs font-bold transition-colors disabled:opacity-50 ${
                      myCancelVote
                        ? 'border-[#FF4D5A] bg-[#FF4D5A]/15 text-[#FF4D5A]'
                        : 'border-zinc-200 bg-zinc-50 text-zinc-600 hover:border-[#FF4D5A]/50 hover:text-[#FF4D5A] dark:border-zinc-800 dark:bg-[#090a0f] dark:text-zinc-300'
                    }`}
                  >
                    {cancelBusy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <XCircle className="h-4 w-4" />
                    )}
                    <span>
                      {myCancelVote
                        ? 'Cancel Voted (Undo)'
                        : partnerCancelVote
                          ? 'Confirm Walk Away'
                          : 'Walk Away / Cancel'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          ) : null}
        </div>

        {/* RIGHT (~35%): Full-Height Docked Live Duel Chat */}
        <aside
          aria-label="Live Duel Chat"
          className={`flex flex-col rounded-2xl border border-zinc-200 bg-white p-4 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)] lg:sticky lg:top-20 lg:h-[calc(100vh-7.5rem)] ${
            mobilePane === 'stage' ? 'hidden lg:flex' : 'flex min-h-[460px]'
          }`}
        >
          <div className="flex items-center justify-between gap-2 border-b border-zinc-200 pb-3 dark:border-zinc-800">
            <div className="flex items-center gap-2">
              <MessageCircle className="h-4 w-4 text-[#00F0FF]" />
              <h3 className="font-display text-sm font-extrabold text-zinc-900 dark:text-white">
                Live Duel Chat
              </h3>
            </div>
            <span className="rounded-md bg-zinc-100 px-2 py-0.5 font-mono text-[11px] tabular-nums text-zinc-500 dark:bg-zinc-800 dark:text-zinc-300">
              {room.messages.length}
            </span>
          </div>

          <div className="mt-3 flex-1 space-y-2.5 overflow-y-auto rounded-xl border border-zinc-200/80 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-[#090a0f]">
            {room.messages.length === 0 ? (
              <p className="py-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
                Discuss offers, stems, or BPM live with your trade partner.
              </p>
            ) : (
              room.messages.map((msg) => {
                const isMine =
                  msg.sender_id === userId && msg.sender_provider === provider;
                return (
                  <div
                    key={msg.id}
                    className={`flex items-start gap-2 ${
                      isMine ? 'flex-row-reverse text-right' : ''
                    }`}
                  >
                    <UserAvatar
                      username={msg.senderProfile?.username}
                      avatarUrl={msg.senderProfile?.avatar_url}
                      size="xs"
                      className="mt-0.5 shrink-0"
                    />
                    <div
                      className={`max-w-[82%] rounded-xl px-3 py-2 text-xs ${
                        isMine
                          ? 'bg-[#00F0FF]/18 text-zinc-900 dark:text-white'
                          : 'border border-zinc-200 bg-white text-zinc-800 dark:border-zinc-800 dark:bg-[#11141c] dark:text-zinc-200'
                      }`}
                    >
                      <p className="text-[10px] font-bold text-zinc-500 dark:text-zinc-400">
                        {getDisplayName(msg.senderProfile)} ·{' '}
                        {formatRelativeTime(msg.created_at)}
                      </p>
                      <p className="mt-0.5 whitespace-pre-wrap break-words leading-relaxed">
                        {msg.body}
                      </p>
                    </div>
                  </div>
                );
              })
            )}
            <div ref={chatEndRef} />
          </div>

          {room.status === 'active' ? (
            <div className="mt-3 space-y-2">
              {/* Quick 1-Tap Chips */}
              <div className="flex flex-wrap gap-1.5">
                {QUICK_CHAT_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    disabled={sendingChat}
                    onClick={() => void sendMessageText(chip)}
                    className="min-h-[30px] rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 text-[11px] font-bold text-zinc-700 transition-colors hover:border-[#00F0FF]/55 hover:text-cyan-700 disabled:opacity-50 dark:border-zinc-800 dark:bg-[#090a0f] dark:text-zinc-300 dark:hover:text-[#00F0FF]"
                  >
                    {chip}
                  </button>
                ))}
              </div>

              <form onSubmit={handleSendChat} className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={1000}
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                  placeholder="Message your duel partner..."
                  className="min-h-[44px] flex-1 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#00F0FF] focus:outline-none dark:border-zinc-800 dark:bg-[#090a0f] dark:text-zinc-100"
                />
                <button
                  type="submit"
                  disabled={sendingChat || !chatText.trim()}
                  className="aftloz-accent-bg flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-extrabold hover:brightness-110 disabled:opacity-50"
                >
                  {sendingChat ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                  <span className="hidden sm:inline">Send</span>
                </button>
              </form>
            </div>
          ) : null}
        </aside>
      </div>

      {/* Inline Genre Suggestion Modal for Undetermined Target Demos */}
      <SuggestGenreModal
        track={suggestingGenreTrack}
        userId={userId}
        provider={provider}
        approvedGenres={approvedGenres}
        onClose={() => setSuggestingGenreTrack(null)}
      />
    </section>
  );
}
