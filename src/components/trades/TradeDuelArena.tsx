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
  type TradeRoomStage,
  type TradeRoomWithDetails,
} from '../../types/database';
import {ProviderBadge} from '../layout/ProviderBadge';
import {UserAvatar} from '../layout/UserAvatar';
import {SuggestGenreModal} from '../tradez/SuggestGenreModal';
import {VideoSnippetPlayer} from '../tradez/VideoSnippetPlayer';
import {WaveformPlayer} from '../tradez/WaveformPlayer';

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
  {tx: '-46px', ty: '-34px', rot: '-120deg', color: '#F59E0B', delay: '0s'},
  {tx: '44px', ty: '-38px', rot: '140deg', color: '#FBBF24', delay: '0.18s'},
  {tx: '-24px', ty: '-48px', rot: '-85deg', color: '#34D399', delay: '0.32s'},
  {tx: '22px', ty: '-52px', rot: '95deg', color: '#EF4444', delay: '0.45s'},
  {tx: '-62px', ty: '-16px', rot: '-160deg', color: '#FBBF24', delay: '0.25s'},
  {tx: '64px', ty: '-18px', rot: '165deg', color: '#34D399', delay: '0.52s'},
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

function getEffectiveStage(room: TradeRoomWithDetails): TradeRoomStage {
  if (room.status === 'cancelled' || room.stage === 'cancelled') return 'cancelled';
  if (room.status === 'completed' || room.stage === 'revealed') return 'revealed';
  if (
    room.stage === 'vault' ||
    (room.requester_lock_in && room.owner_lock_in && Boolean(room.accepted_offer_id))
  ) {
    return 'vault';
  }
  return 'sampling';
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

  // Stage 1: Demo Sampling state
  const [offerSource, setOfferSource] = useState<'upload' | 'library'>('upload');
  const [myDemos, setMyDemos] = useState<TrackWithDetails[]>([]);
  const [loadingLibrary, setLoadingLibrary] = useState(false);
  const [selectedLibraryId, setSelectedLibraryId] = useState('');

  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadMediaType, setUploadMediaType] = useState<MediaType>('audio');
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [submittingOffer, setSubmittingOffer] = useState(false);

  // Stage 2: Sealed Full-Track Vault state (NO 1:00 duration limit)
  const [vaultFile, setVaultFile] = useState<File | null>(null);
  const [vaultMediaType, setVaultMediaType] = useState<MediaType>('audio');
  const [vaultTitle, setVaultTitle] = useState('');
  const [vaultProgress, setVaultProgress] = useState<number | null>(null);
  const [submittingVault, setSubmittingVault] = useState(false);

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
  const vaultFileInputRef = useRef<HTMLInputElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const notifiedCompletedRef = useRef(
    initialRoom.status === 'completed' || initialRoom.stage === 'revealed',
  );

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
      const fresh = await tradeService.fetchTradeRoomById(room.id, userId, provider);
      if (!fresh) return;
      setRoom(fresh);
      onRoomUpdated(fresh);
      if (
        (fresh.status === 'completed' || fresh.stage === 'revealed') &&
        !notifiedCompletedRef.current
      ) {
        notifiedCompletedRef.current = true;
        onTradeCompleted?.();
      }
    } catch {
      // Non-fatal
    }
  }, [room.id, userId, provider, onRoomUpdated, onTradeCompleted]);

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

  const stage = getEffectiveStage(room);
  const isCancelled = stage === 'cancelled';
  const isRevealed = stage === 'revealed';
  const isVault = stage === 'vault';
  const isSampling = stage === 'sampling';

  const countdown = formatCountdown(room.expires_at, nowMs);
  const myLockedIn = isRequester ? room.requester_lock_in : room.owner_lock_in;
  const partnerLockedIn = isRequester ? room.owner_lock_in : room.requester_lock_in;
  const myCancelVote = isRequester ? room.requester_cancel : room.owner_cancel;
  const partnerCancelVote = isRequester ? room.owner_cancel : room.requester_cancel;

  const myVaultReady = isPostOwner
    ? Boolean(room.owner_vault_ready ?? room.owner_full_track_url)
    : Boolean(room.requester_vault_ready ?? room.requester_full_track_url);
  const partnerVaultReady = isPostOwner
    ? Boolean(room.requester_vault_ready ?? room.requester_full_track_url)
    : Boolean(room.owner_vault_ready ?? room.owner_full_track_url);
  const partnerProfile = isPostOwner ? room.requesterProfile : room.ownerProfile;

  const unreadMobileChat = Math.max(0, room.messages.length - seenMessageCount);
  const isTargetUndetermined =
    (room.targetTrack?.genre ?? UNDETERMINED_GENRE) === UNDETERMINED_GENRE;

  const ownerFullUrl = room.owner_full_track_url || room.targetTrack?.audio_url || '';
  const ownerFullTitle =
    room.owner_full_title || room.targetTrack?.title || 'Owner Full Track';
  const ownerFullMediaType: MediaType =
    room.owner_full_media_type ?? room.targetTrack?.media_type ?? 'audio';

  const requesterFullUrl =
    room.requester_full_track_url || acceptedOffer?.media_url || '';
  const requesterFullTitle =
    room.requester_full_title || acceptedOffer?.title || 'Challenger Full Track';
  const requesterFullMediaType: MediaType =
    room.requester_full_media_type ?? acceptedOffer?.media_type ?? 'audio';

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

  const handleVaultFileSelect = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const detected = detectMediaType(file);
    if (!detected) {
      showError(
        'Unsupported format',
        'Pick an audio (.mp3, .m4a, .wav, .aac, .ogg) or video (.mp4, .mov, .webm) file.',
      );
      if (vaultFileInputRef.current) vaultFileInputRef.current.value = '';
      return;
    }

    // Stage 2 Vault validates media format & <= 35 MB ONLY (no 1:00 duration cap)
    const validation =
      detected === 'video'
        ? uploadService.validateVideoFile(file)
        : uploadService.validateAudioFile(file);
    if (!validation.valid) {
      showError('Invalid file', validation.error);
      if (vaultFileInputRef.current) vaultFileInputRef.current.value = '';
      return;
    }

    setVaultMediaType(detected);
    setVaultFile(file);
    if (!vaultTitle.trim()) {
      setVaultTitle(buildAutoTitleFromFilename(file.name));
    }
  };

  const handleSubmitOffer = async (e: FormEvent) => {
    e.preventDefault();
    if (
      submittingOffer ||
      !isSampling ||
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
          throw new Error('Stage 1 demo snippets must be 1:00 or shorter.');
        }

        setUploadProgress(5);
        upsertProgressToast(toastId, 'Uploading demo offer...', 'Signing upload', 5);
        const signed = await uploadService.fetchSignedUploadPayload();
        const uploaded = await uploadService.uploadMediaToCloudinary(
          uploadFile,
          signed,
          (pct) => {
            setUploadProgress(pct);
            upsertProgressToast(
              toastId,
              'Uploading demo offer...',
              `${pct}% uploaded`,
              pct,
            );
          },
        );
        if (
          typeof uploaded.duration === 'number' &&
          uploaded.duration > maxDur + 0.5
        ) {
          throw new Error('Stage 1 demo snippet exceeds the 1:00 maximum duration.');
        }

        mediaUrl = uploaded.secure_url;
        publicId = uploaded.public_id;
        mediaType = uploadMediaType;
        title =
          uploadTitle.trim() ||
          buildAutoTitleFromFilename(uploadFile.name) ||
          'Demo Offer';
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
        'Demo offer submitted!',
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

  const handleSubmitVaultFullTrack = async (e: FormEvent) => {
    e.preventDefault();
    if (submittingVault || !isVault) return;
    if (!vaultFile) {
      showError('Select your full track', 'Choose an audio or video file (up to 35 MB).');
      return;
    }

    const toastId = 'duel-vault-upload';
    setSubmittingVault(true);
    try {
      await uploadService.verifyFileReadable(vaultFile);
      setVaultProgress(5);
      upsertProgressToast(toastId, 'Uploading full track to Vault...', 'Signing upload', 5);
      const signed = await uploadService.fetchSignedUploadPayload();
      const uploaded = await uploadService.uploadMediaToCloudinary(
        vaultFile,
        signed,
        (pct) => {
          setVaultProgress(pct);
          upsertProgressToast(
            toastId,
            'Uploading full track to Vault...',
            `${pct}% uploaded`,
            pct,
          );
        },
      );
      dismissToast(toastId);

      const finalTitle =
        vaultTitle.trim() ||
        buildAutoTitleFromFilename(vaultFile.name) ||
        'Full Track';

      const updated = await tradeService.submitVaultFullTrack({
        room,
        userId,
        provider,
        title: finalTitle,
        mediaUrl: uploaded.secure_url,
        mediaType: vaultMediaType,
        isOwnerActor,
      });

      setVaultFile(null);
      setVaultTitle('');
      setVaultProgress(null);
      if (vaultFileInputRef.current) vaultFileInputRef.current.value = '';

      if (updated.status === 'completed' || updated.stage === 'revealed') {
        notifiedCompletedRef.current = true;
        showSuccess(
          'DEAL SEALED — FULL TRACKS UNLOCKED!',
          'Both full-length tracks are ready below. Room closes in 2 minutes.',
        );
        onTradeCompleted?.();
      } else {
        showSuccess(
          'Full track locked in Vault!',
          'Waiting for your partner to upload theirs before both reveal.',
        );
      }

      await refreshRoom();
    } catch (err) {
      dismissToast(toastId);
      showError('Vault upload failed', err);
    } finally {
      setSubmittingVault(false);
      setVaultProgress(null);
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
        decision === 'accepted' ? 'Demo selected!' : 'Demo rejected',
        decision === 'accepted'
          ? 'Both sides can now click Like Demo ✓ to unlock Stage 2.'
          : undefined,
      );
      await refreshRoom();
    } catch (err) {
      showError('Could not review demo', err);
    } finally {
      setReviewingOfferId(null);
    }
  };

  const handleToggleLockIn = async () => {
    if (lockBusy || !isSampling) return;
    setLockBusy(true);
    try {
      const updated = await tradeService.toggleRoomLockIn({
        room,
        userId,
        provider,
        lockIn: !myLockedIn,
        isOwnerActor,
      });
      const movedToVault =
        updated.stage === 'vault' ||
        (updated.requester_lock_in && updated.owner_lock_in);
      if (movedToVault) {
        showSuccess(
          'Stage 2 Unlocked — Full-Track Vault Open!',
          'Upload your full-length track privately. Both reveal together.',
        );
      } else {
        showSuccess(!myLockedIn ? 'Demo Liked!' : 'Approval removed');
      }
      await refreshRoom();
    } catch (err) {
      showError('Could not update demo approval', err);
    } finally {
      setLockBusy(false);
    }
  };

  const handleToggleCancel = async () => {
    if (cancelBusy || isRevealed || isCancelled) return;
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
          'This duel room will close automatically in 2 minutes.',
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
    if (sendingChat || !clean || isCancelled || isRevealed) return;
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
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200/80 bg-white p-4 dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-zinc-200/80 bg-zinc-50 px-3 text-xs font-bold text-zinc-700 hover:bg-zinc-100 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)] dark:text-zinc-200 dark:hover:bg-white/[0.06]"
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
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/45 bg-amber-500/12 px-3 py-1.5 font-mono text-[11px] font-bold tabular-nums text-amber-700 dark:text-amber-300">
              <Clock className="h-3.5 w-3.5" />
              <span>Room closes in {countdown}</span>
            </span>
          ) : null}

          <span
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-extrabold uppercase tracking-wide ${
              isRevealed
                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                : isCancelled
                  ? 'border-[#FF4D5A]/50 bg-[#FF4D5A]/15 text-[#FF4D5A]'
                  : isVault
                    ? 'border-amber-500/50 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    : 'aftloz-accent-soft'
            }`}
          >
            {isRevealed
              ? 'Deal Sealed'
              : isCancelled
                ? 'Cancelled'
                : isVault
                  ? 'Stage 2 · Vault Open'
                  : 'Stage 1 · Demo Sampling'}
          </span>
        </div>
      </div>

      {/* 3-Stage Stepper */}
      <div className="grid grid-cols-3 gap-2 rounded-2xl border border-zinc-200/80 bg-white p-2 dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]">
        {[
          {
            num: '1',
            label: 'Demo Sampling',
            active: isSampling,
            done: isVault || isRevealed,
          },
          {
            num: '2',
            label: 'Full-Track Vault',
            active: isVault,
            done: isRevealed,
          },
          {
            num: '3',
            label: 'Full Reveal',
            active: isRevealed,
            done: isRevealed,
          },
        ].map((step) => (
          <div
            key={step.num}
            className={`flex items-center justify-center gap-2 rounded-xl px-2.5 py-2 text-xs font-bold transition-colors ${
              step.active
                ? 'aftloz-accent-soft border'
                : step.done
                  ? 'border border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border border-transparent text-zinc-400 dark:text-zinc-500'
            }`}
          >
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-black/10 font-mono text-[10px] font-extrabold dark:bg-white/10">
              {step.done && !step.active ? (
                <Check className="h-3 w-3" />
              ) : (
                step.num
              )}
            </span>
            <span className="truncate">{step.label}</span>
          </div>
        ))}
      </div>

      {/* Cancelled Notice */}
      {isCancelled ? (
        <div className="rounded-2xl border border-[#FF4D5A]/45 bg-[#FF4D5A]/10 p-5 text-center">
          <p className="font-display text-base font-extrabold text-[#FF4D5A]">
            Trade Duel Cancelled
          </p>
          <p className="mt-1 text-xs text-zinc-700 dark:text-zinc-300">
            Both participants agreed to walk away. Sealed files were never revealed.
            {countdown ? ` Room closes in ${countdown}.` : ''}
          </p>
        </div>
      ) : null}

      {/* Stage 3: Celebratory Deal Sealed Banner + Side-by-Side Full Track Reveal */}
      {isRevealed ? (
        <div className="space-y-4">
          <div className="aftloz-duel-celebrate relative overflow-hidden rounded-2xl border border-emerald-400/55 bg-gradient-to-r from-amber-500/15 via-emerald-500/15 to-amber-400/15 p-5 shadow-[0_0_40px_-10px_rgba(245,158,11,0.4)]">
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

            <div className="relative z-10 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3.5">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-emerald-400/60 bg-emerald-500/20 text-emerald-600 dark:text-emerald-300">
                  <Handshake className="h-6 w-6" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Sparkles className="h-4 w-4 text-amber-400" />
                    <h3 className="font-display text-lg font-black tracking-tight text-zinc-900 dark:text-white">
                      DEAL SEALED — FULL TRACKS UNLOCKED!
                    </h3>
                  </div>
                  <p className="mt-0.5 text-xs font-medium text-zinc-700 dark:text-zinc-200">
                    Both full-length tracks are unlocked for streaming and download.
                    {countdown ? ` Room closes in ${countdown}.` : ''}
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {/* Post Owner Full Track Reveal Card */}
            <div className="rounded-2xl border border-emerald-500/40 bg-white p-4 sm:p-5 dark:bg-[var(--aftloz-surface)]">
              <div className="flex items-center justify-between gap-2">
                <span className="rounded-md border border-amber-500/45 bg-amber-500/12 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                  Post Owner Full Track
                </span>
                <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                  <Unlock className="h-3 w-3" />
                  <span>Unlocked</span>
                </span>
              </div>

              <div className="mt-3 flex items-center gap-2.5">
                <UserAvatar
                  username={room.ownerProfile?.username}
                  avatarUrl={room.ownerProfile?.avatar_url}
                  isOwner={room.ownerProfile?.is_owner === true}
                  size="sm"
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-extrabold text-zinc-900 dark:text-white">
                    {ownerFullTitle}
                  </p>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    From {getDisplayName(room.ownerProfile)}
                  </p>
                </div>
              </div>

              <div className="mt-3">
                {ownerFullUrl ? (
                  ownerFullMediaType === 'video' ? (
                    <VideoSnippetPlayer
                      trackId={`reveal-owner-${room.id}`}
                      videoUrl={ownerFullUrl}
                      initialDurationSeconds={null}
                      title={ownerFullTitle}
                    />
                  ) : (
                    <WaveformPlayer
                      trackId={`reveal-owner-${room.id}`}
                      audioUrl={ownerFullUrl}
                      initialDurationSeconds={null}
                      trackTitle={ownerFullTitle}
                    />
                  )
                ) : (
                  <p className="text-xs text-zinc-500">Full track unavailable.</p>
                )}
              </div>

              {ownerFullUrl ? (
                <button
                  type="button"
                  disabled={downloadingKey === 'duel:owner-full'}
                  onClick={() =>
                    void handleDownload(
                      'duel:owner-full',
                      ownerFullUrl,
                      ownerFullTitle,
                      ownerFullMediaType,
                    )
                  }
                  className="aftloz-accent-bg mt-3 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 text-xs font-extrabold hover:brightness-110 disabled:opacity-50"
                >
                  {downloadingKey === 'duel:owner-full' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Download className="h-4 w-4" />
                  )}
                  <span>Download Full Track</span>
                </button>
              ) : null}
            </div>

            {/* Challenger Full Track Reveal Card */}
            <div className="rounded-2xl border border-emerald-500/40 bg-white p-4 sm:p-5 dark:bg-[var(--aftloz-surface)]">
              <div className="flex items-center justify-between gap-2">
                <span className="aftloz-accent-soft rounded-md border px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider">
                  Challenger Full Track
                </span>
                <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                  <Unlock className="h-3 w-3" />
                  <span>Unlocked</span>
                </span>
              </div>

              <div className="mt-3 flex items-center gap-2.5">
                <UserAvatar
                  username={room.requesterProfile?.username}
                  avatarUrl={room.requesterProfile?.avatar_url}
                  isOwner={room.requesterProfile?.is_owner === true}
                  size="sm"
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-extrabold text-zinc-900 dark:text-white">
                    {requesterFullTitle}
                  </p>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    From {getDisplayName(room.requesterProfile)}
                  </p>
                </div>
              </div>

              <div className="mt-3">
                {requesterFullUrl ? (
                  requesterFullMediaType === 'video' ? (
                    <VideoSnippetPlayer
                      trackId={`reveal-req-${room.id}`}
                      videoUrl={requesterFullUrl}
                      initialDurationSeconds={null}
                      title={requesterFullTitle}
                    />
                  ) : (
                    <WaveformPlayer
                      trackId={`reveal-req-${room.id}`}
                      audioUrl={requesterFullUrl}
                      initialDurationSeconds={null}
                      trackTitle={requesterFullTitle}
                    />
                  )
                ) : (
                  <p className="text-xs text-zinc-500">Full track unavailable.</p>
                )}
              </div>

              {requesterFullUrl ? (
                <button
                  type="button"
                  disabled={downloadingKey === 'duel:req-full'}
                  onClick={() =>
                    void handleDownload(
                      'duel:req-full',
                      requesterFullUrl,
                      requesterFullTitle,
                      requesterFullMediaType,
                    )
                  }
                  className="mt-3 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-xs font-extrabold text-white hover:brightness-110 disabled:opacity-50"
                >
                  {downloadingKey === 'duel:req-full' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Download className="h-4 w-4" />
                  )}
                  <span>Download Full Track</span>
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {/* Mobile Instant Toggle: Duel Stage vs Live Chat */}
      <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-zinc-200/80 bg-zinc-100 p-1 lg:hidden dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]">
        <button
          type="button"
          onClick={() => setMobilePane('stage')}
          className={`flex min-h-[42px] items-center justify-center gap-2 rounded-xl text-xs font-bold transition-colors ${
            mobilePane === 'stage'
              ? 'bg-white text-zinc-900 shadow-sm dark:bg-[var(--aftloz-bg)] dark:text-white'
              : 'text-zinc-500 dark:text-zinc-400'
          }`}
        >
          <Swords className="aftloz-accent-text h-4 w-4" />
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
              ? 'bg-white text-zinc-900 shadow-sm dark:bg-[var(--aftloz-bg)] dark:text-white'
              : 'text-zinc-500 dark:text-zinc-400'
          }`}
        >
          <MessageCircle className="h-4 w-4 text-amber-400" />
          <span>Live Chat ({room.messages.length})</span>
          {unreadMobileChat > 0 && mobilePane !== 'chat' ? (
            <span className="h-2.5 w-2.5 rounded-full bg-[#FF4D5A]" />
          ) : null}
        </button>
      </div>

      {/* 2-Column Split Layout: ~65% VS Duel Stage | ~35% Live Duel Chat */}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.75fr)_minmax(310px,1fr)]">
        {/* LEFT (~65%): Stage 1 Sampling or Stage 2 Sealed Vault */}
        <div
          className={`space-y-4 ${
            mobilePane === 'chat' ? 'hidden lg:block' : 'block'
          }`}
        >
          {/* Stage 2: Sealed Full-Track Vault */}
          {isVault ? (
            <div className="space-y-4">
              <div className="rounded-2xl border border-amber-500/40 bg-white p-5 dark:bg-[var(--aftloz-surface)]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-500/40 bg-amber-500/12 text-amber-400">
                      <Lock className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="font-display text-base font-extrabold text-zinc-900 dark:text-white">
                        Stage 2: Sealed Full-Track Vault
                      </h3>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        Both demos approved. Upload full-length files (no 1:00 cap, 35 MB max) — both unlock at once.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-zinc-200/80 bg-zinc-50 p-3.5 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-zinc-900 dark:text-white">
                        {getDisplayName(room.ownerProfile)} (Owner)
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-extrabold ${
                          room.owner_vault_ready
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-zinc-200/70 text-zinc-600 dark:bg-white/[0.06] dark:text-zinc-400'
                        }`}
                      >
                        {room.owner_vault_ready ? 'Ready & Sealed 🔒' : 'Waiting...'}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                      {room.owner_vault_ready
                        ? isPostOwner
                          ? `Locked: ${room.owner_full_title || 'Full Track'}`
                          : 'Sealed in vault — unlocks when both upload.'
                        : 'Has not dropped full track yet.'}
                    </p>
                  </div>

                  <div className="rounded-xl border border-zinc-200/80 bg-zinc-50 p-3.5 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-zinc-900 dark:text-white">
                        {getDisplayName(room.requesterProfile)} (Challenger)
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-extrabold ${
                          room.requester_vault_ready
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-zinc-200/70 text-zinc-600 dark:bg-white/[0.06] dark:text-zinc-400'
                        }`}
                      >
                        {room.requester_vault_ready ? 'Ready & Sealed 🔒' : 'Waiting...'}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                      {room.requester_vault_ready
                        ? isRequester
                          ? `Locked: ${room.requester_full_title || 'Full Track'}`
                          : 'Sealed in vault — unlocks when both upload.'
                        : 'Has not dropped full track yet.'}
                    </p>
                  </div>
                </div>

                <form
                  onSubmit={handleSubmitVaultFullTrack}
                  className="mt-4 space-y-3 border-t border-zinc-200/80 pt-4 dark:border-white/[0.07]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-zinc-900 dark:text-white">
                      {myVaultReady
                        ? 'Replace Your Sealed Full Track (Optional)'
                        : 'Upload Your Full-Length Track'}
                    </span>
                    <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                      Full length allowed · Max 35 MB
                    </span>
                  </div>

                  <input
                    ref={vaultFileInputRef}
                    id={`duel-vault-file-${room.id}`}
                    type="file"
                    accept="audio/*,video/*,.mp3,.m4a,.wav,.aac,.ogg,.flac,.opus,.mp4,.mov,.webm,.m4v"
                    onChange={handleVaultFileSelect}
                    disabled={submittingVault}
                    className="sr-only"
                  />
                  <label
                    htmlFor={`duel-vault-file-${room.id}`}
                    className="flex min-h-[88px] cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-zinc-300 bg-zinc-50 p-4 text-center transition-colors hover:border-[var(--aftloz-accent)] dark:border-white/[0.12] dark:bg-[var(--aftloz-bg)]"
                  >
                    <UploadCloud className="aftloz-accent-text h-5 w-5" />
                    {vaultFile ? (
                      <p className="mt-1.5 max-w-full truncate text-xs font-bold text-zinc-900 dark:text-white">
                        {vaultFile.name} ({formatFileSize(vaultFile.size)})
                      </p>
                    ) : (
                      <p className="mt-1.5 text-xs font-bold text-zinc-700 dark:text-zinc-300">
                        Pick full audio or video file (no duration cap · 35 MB max)
                      </p>
                    )}
                  </label>

                  <input
                    type="text"
                    maxLength={120}
                    value={vaultTitle}
                    onChange={(e) => setVaultTitle(e.target.value)}
                    placeholder="Full track title (auto-filled from file name)..."
                    className="min-h-[42px] w-full rounded-xl border border-zinc-200/80 bg-zinc-50 px-3 text-xs text-zinc-900 focus:border-[var(--aftloz-accent)] focus:outline-none dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)] dark:text-zinc-100"
                  />

                  {vaultProgress !== null ? (
                    <div className="aftloz-accent-soft rounded-xl border p-2.5">
                      <div className="flex items-center justify-between text-[11px] font-bold">
                        <span>Uploading full track to Vault...</span>
                        <span className="font-mono tabular-nums">{vaultProgress}%</span>
                      </div>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                        <div
                          className="aftloz-accent-bg h-full transition-[width] duration-150"
                          style={{width: `${vaultProgress}%`}}
                        />
                      </div>
                    </div>
                  ) : null}

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="submit"
                      disabled={submittingVault || !vaultFile}
                      className="aftloz-accent-bg flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl px-4 text-xs font-extrabold hover:brightness-110 disabled:opacity-50"
                    >
                      {submittingVault ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Lock className="h-4 w-4" />
                      )}
                      <span>
                        {submittingVault
                          ? 'Sealing in Vault...'
                          : myVaultReady
                            ? 'Update Sealed Full Track'
                            : 'Lock Full Track in Vault'}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={cancelBusy}
                      onClick={() => void handleToggleCancel()}
                      className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-3.5 text-xs font-bold transition-colors disabled:opacity-50 ${
                        myCancelVote
                          ? 'border-[#FF4D5A] bg-[#FF4D5A]/15 text-[#FF4D5A]'
                          : 'border-zinc-200/80 bg-zinc-50 text-zinc-600 hover:border-[#FF4D5A]/50 hover:text-[#FF4D5A] dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)] dark:text-zinc-300'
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
                            : 'Walk Away'}
                      </span>
                    </button>
                  </div>

                  {myVaultReady && !partnerVaultReady ? (
                    <p className="text-center text-xs font-semibold text-amber-600 dark:text-amber-300">
                      Waiting for {getDisplayName(partnerProfile)} to upload their full track...
                    </p>
                  ) : null}
                </form>
              </div>
            </div>
          ) : null}

          {/* Stage 1 Cards: Shown during Sampling (and kept as reference summary if not in Vault-only) */}
          {!isVault && !isRevealed ? (
            <div className="grid gap-4 md:grid-cols-2">
              {/* Post Owner Target Slot */}
              <div className="rounded-2xl border border-zinc-200/80 bg-white p-4 sm:p-5 dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]">
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-md border border-amber-500/45 bg-amber-500/12 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                    Post Owner Slot
                  </span>

                  <span
                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-bold ${
                      room.owner_lock_in
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : room.owner_cancel
                          ? 'bg-[#FF4D5A]/15 text-[#FF4D5A]'
                          : 'bg-zinc-100 text-zinc-500 dark:bg-white/[0.06] dark:text-zinc-400'
                    }`}
                  >
                    {room.owner_lock_in ? (
                      <>
                        <Check className="h-3 w-3" />
                        <span>Demo Liked</span>
                      </>
                    ) : room.owner_cancel ? (
                      <span>Requested Cancel</span>
                    ) : (
                      <>
                        <Unlock className="h-3 w-3" />
                        <span>Reviewing</span>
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
                    isOwner={room.ownerProfile?.is_owner === true}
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

                <div className="mt-4 rounded-xl border border-zinc-200/80 bg-zinc-50 p-3.5 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      {room.targetTrack?.media_type === 'video' ? (
                        <FileVideo className="h-4 w-4 shrink-0 text-amber-400" />
                      ) : (
                        <FileAudio className="aftloz-accent-text h-4 w-4 shrink-0" />
                      )}
                      <p className="truncate text-sm font-extrabold text-zinc-900 dark:text-white">
                        {room.targetTrack?.title ?? 'Target Demo'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {room.targetTrack?.genre ? (
                        <span className="shrink-0 rounded-md border border-zinc-200/80 bg-white px-2 py-0.5 text-[10px] font-bold text-zinc-600 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)] dark:text-zinc-300">
                          {room.targetTrack.genre}
                        </span>
                      ) : null}

                      {isTargetUndetermined && room.targetTrack ? (
                        <button
                          type="button"
                          onClick={handleOpenSuggestTargetGenre}
                          className="inline-flex items-center gap-1 rounded-md border border-amber-500/50 bg-amber-500/12 px-2 py-0.5 text-[10px] font-extrabold text-amber-800 transition-colors hover:bg-amber-500/22 dark:text-amber-300"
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
                        controlsList="nodownload"
                        playsInline
                        preload="metadata"
                        className="mt-3 max-h-56 w-full rounded-xl bg-black"
                      />
                    ) : (
                      <audio
                        src={room.targetTrack.audio_url}
                        controls
                        controlsList="nodownload"
                        preload="metadata"
                        className="mt-3 h-10 w-full"
                      />
                    )
                  ) : (
                    <p className="mt-2 text-xs text-zinc-500">Target media unavailable.</p>
                  )}

                  <p className="mt-2 flex items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                    <Lock className="h-3 w-3 text-amber-400" />
                    <span>1:00 demo preview — full tracks exchange in Stage 2.</span>
                  </p>
                </div>
              </div>

              {/* Challenger Offer Slot (Max 10 Demo Offers) */}
              <div className="rounded-2xl border border-zinc-200/80 bg-white p-4 sm:p-5 dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="aftloz-accent-soft rounded-md border px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider">
                      Requester Slot
                    </span>
                    <span className="rounded-md bg-zinc-100 px-2 py-0.5 font-mono text-[11px] font-extrabold tabular-nums text-zinc-700 dark:bg-white/[0.06] dark:text-zinc-200">
                      Offer {room.attempts_used} / {MAX_DUEL_OFFERS}
                    </span>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-bold ${
                      room.requester_lock_in
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : room.requester_cancel
                          ? 'bg-[#FF4D5A]/15 text-[#FF4D5A]'
                          : 'bg-zinc-100 text-zinc-500 dark:bg-white/[0.06] dark:text-zinc-400'
                    }`}
                  >
                    {room.requester_lock_in ? (
                      <>
                        <Check className="h-3 w-3" />
                        <span>Demo Liked</span>
                      </>
                    ) : room.requester_cancel ? (
                      <span>Requested Cancel</span>
                    ) : (
                      <>
                        <Unlock className="h-3 w-3" />
                        <span>Reviewing</span>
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
                    isOwner={room.requesterProfile?.is_owner === true}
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
                    <div className="rounded-xl border border-dashed border-zinc-300 bg-zinc-50 p-4 text-center dark:border-white/[0.1] dark:bg-[var(--aftloz-bg)]">
                      <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                        No demo offers dropped yet
                      </p>
                      <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                        {isRequester
                          ? `Upload a 1:00 demo snippet below (up to ${MAX_DUEL_OFFERS} offers).`
                          : 'Waiting for challenger to upload a demo snippet.'}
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
                                ? 'border-zinc-200/70 bg-zinc-50/70 opacity-70 dark:border-white/[0.06] dark:bg-[var(--aftloz-bg)]'
                                : 'border-zinc-200/80 bg-zinc-50 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)]'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-2">
                              <span className="rounded-md bg-zinc-200 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-zinc-700 dark:bg-white/[0.08] dark:text-zinc-300">
                                #{offer.attempt_number}
                              </span>
                              {offer.media_type === 'video' ? (
                                <FileVideo className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                              ) : (
                                <FileAudio className="aftloz-accent-text h-3.5 w-3.5 shrink-0" />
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
                                    : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              }`}
                            >
                              {isSelectedAccepted ? 'Accepted' : offer.status}
                            </span>
                          </div>

                          {offer.media_type === 'video' ? (
                            <video
                              src={offer.media_url}
                              controls
                              controlsList="nodownload"
                              playsInline
                              preload="metadata"
                              className="mt-2.5 max-h-48 w-full rounded-lg bg-black"
                            />
                          ) : (
                            <audio
                              src={offer.media_url}
                              controls
                              controlsList="nodownload"
                              preload="metadata"
                              className="mt-2.5 h-9 w-full"
                            />
                          )}

                          {isPostOwner &&
                          isSampling &&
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
                                <span>Accept Demo</span>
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
                                className="flex min-h-[38px] items-center justify-center gap-1 rounded-lg border border-zinc-300 bg-white px-3 text-xs font-bold text-zinc-700 hover:border-[#FF4D5A]/50 hover:text-[#FF4D5A] disabled:opacity-50 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)] dark:text-zinc-200"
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

                {/* Requester New Demo Offer Form */}
                {isRequester && isSampling ? (
                  room.attempts_used >= MAX_DUEL_OFFERS ? (
                    <div className="mt-4 rounded-xl border border-[#FF4D5A]/35 bg-[#FF4D5A]/10 p-3 text-center text-xs font-bold text-[#FF4D5A]">
                      {MAX_DUEL_OFFERS} / {MAX_DUEL_OFFERS} offer attempts used.
                    </div>
                  ) : (
                    <form
                      onSubmit={handleSubmitOffer}
                      className="mt-4 space-y-3 border-t border-zinc-200/80 pt-4 dark:border-white/[0.07]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-zinc-900 dark:text-white">
                          Send Demo Offer ({room.attempts_used + 1} / {MAX_DUEL_OFFERS})
                        </span>
                        <div className="inline-flex rounded-lg border border-zinc-200/80 bg-zinc-100 p-0.5 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)]">
                          <button
                            type="button"
                            onClick={() => setOfferSource('upload')}
                            className={`rounded-md px-2.5 py-1 text-[11px] font-bold ${
                              offerSource === 'upload'
                                ? 'bg-white text-zinc-900 shadow-sm dark:bg-white/[0.1] dark:text-white'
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
                                ? 'bg-white text-zinc-900 shadow-sm dark:bg-white/[0.1] dark:text-white'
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
                            className="flex min-h-[72px] cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-zinc-300 bg-zinc-50 p-3 text-center transition-colors hover:border-[var(--aftloz-accent)] dark:border-white/[0.1] dark:bg-[var(--aftloz-bg)]"
                          >
                            <UploadCloud className="aftloz-accent-text h-4 w-4" />
                            {uploadFile ? (
                              <p className="mt-1 max-w-full truncate text-xs font-bold text-zinc-900 dark:text-white">
                                {uploadFile.name} ({formatFileSize(uploadFile.size)})
                              </p>
                            ) : (
                              <p className="mt-1 text-xs font-bold text-zinc-700 dark:text-zinc-300">
                                Pick 1:00 demo audio or video (max 35 MB)
                              </p>
                            )}
                          </label>

                          <input
                            type="text"
                            maxLength={120}
                            value={uploadTitle}
                            onChange={(e) => setUploadTitle(e.target.value)}
                            placeholder="Demo title (auto-filled from file name)..."
                            className="min-h-[40px] w-full rounded-xl border border-zinc-200/80 bg-zinc-50 px-3 text-xs text-zinc-900 focus:border-[var(--aftloz-accent)] focus:outline-none dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)] dark:text-zinc-100"
                          />

                          {uploadProgress !== null ? (
                            <div className="aftloz-accent-soft rounded-xl border p-2.5">
                              <div className="flex items-center justify-between text-[11px] font-bold">
                                <span>Uploading demo offer...</span>
                                <span className="font-mono tabular-nums">
                                  {uploadProgress}%
                                </span>
                              </div>
                              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                                <div
                                  className="aftloz-accent-bg h-full transition-[width] duration-150"
                                  style={{width: `${uploadProgress}%`}}
                                />
                              </div>
                            </div>
                          ) : null}
                        </div>
                      ) : loadingLibrary ? (
                        <div className="flex items-center gap-2 text-xs text-zinc-500">
                          <Loader2 className="aftloz-accent-text h-4 w-4 animate-spin" />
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
                                    ? 'aftloz-accent-soft'
                                    : 'border-zinc-200/80 bg-zinc-50 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)]'
                                }`}
                              >
                                <span className="truncate font-bold text-zinc-900 dark:text-white">
                                  {d.title}
                                </span>
                                {selected ? (
                                  <CheckCircle2 className="aftloz-accent-text h-4 w-4 shrink-0" />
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
                            ? 'Submitting Demo...'
                            : 'Submit Demo to Arena'}
                        </span>
                      </button>
                    </form>
                  )
                ) : null}
              </div>
            </div>
          ) : null}

          {/* Stage 1 Mutual Demo Approval Action Bar */}
          {isSampling ? (
            <div className="rounded-2xl border border-zinc-200/80 bg-white p-4 dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-zinc-900 dark:text-white">
                    <ShieldCheck className="aftloz-accent-text h-4 w-4" />
                    <span>Stage 1: Demo Approval</span>
                    <span className="rounded-md bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-zinc-600 dark:bg-white/[0.06] dark:text-zinc-300">
                      {(room.requester_lock_in ? 1 : 0) +
                        (room.owner_lock_in ? 1 : 0)}{' '}
                      / 2 Approved
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    {!room.accepted_offer_id
                      ? 'Post Owner must accept a demo offer before approving Stage 1.'
                      : partnerLockedIn && !myLockedIn
                        ? 'Partner liked the demo! Click Like Demo ✓ to unlock the Full-Track Vault.'
                        : myLockedIn && !partnerLockedIn
                          ? 'You approved — waiting for your partner to click Like Demo ✓...'
                          : 'Both sides click Like Demo ✓ to advance to the Stage 2 Full-Track Vault.'}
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
                        : 'aftloz-accent-bg shadow-md hover:brightness-110'
                    }`}
                  >
                    {lockBusy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Check className="h-4 w-4" />
                    )}
                    <span>
                      {myLockedIn ? 'Demo Liked ✓ (Undo)' : 'Like Demo ✓'}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={cancelBusy}
                    onClick={() => void handleToggleCancel()}
                    className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-3.5 text-xs font-bold transition-colors disabled:opacity-50 ${
                      myCancelVote
                        ? 'border-[#FF4D5A] bg-[#FF4D5A]/15 text-[#FF4D5A]'
                        : 'border-zinc-200/80 bg-zinc-50 text-zinc-600 hover:border-[#FF4D5A]/50 hover:text-[#FF4D5A] dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)] dark:text-zinc-300'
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
          className={`flex flex-col rounded-2xl border border-zinc-200/80 bg-white p-4 dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)] lg:sticky lg:top-20 lg:h-[calc(100vh-7.5rem)] ${
            mobilePane === 'stage' ? 'hidden lg:flex' : 'flex min-h-[460px]'
          }`}
        >
          <div className="flex items-center justify-between gap-2 border-b border-zinc-200/80 pb-3 dark:border-white/[0.07]">
            <div className="flex items-center gap-2">
              <MessageCircle className="aftloz-accent-text h-4 w-4" />
              <h3 className="font-display text-sm font-extrabold text-zinc-900 dark:text-white">
                Live Duel Chat
              </h3>
            </div>
            <span className="rounded-md bg-zinc-100 px-2 py-0.5 font-mono text-[11px] tabular-nums text-zinc-500 dark:bg-white/[0.06] dark:text-zinc-300">
              {room.messages.length}
            </span>
          </div>

          <div className="mt-3 flex-1 space-y-2.5 overflow-y-auto rounded-xl border border-zinc-200/80 bg-zinc-50 p-3 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)]">
            {room.messages.length === 0 ? (
              <p className="py-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
                Discuss demos, stems, or BPM live with your trade partner.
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
                      isOwner={msg.senderProfile?.is_owner === true}
                      size="xs"
                      className="mt-0.5 shrink-0"
                    />
                    <div
                      className={`max-w-[82%] rounded-xl px-3 py-2 text-xs ${
                        isMine
                          ? 'aftloz-accent-soft border text-zinc-900 dark:text-white'
                          : 'border border-zinc-200/80 bg-white text-zinc-800 dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)] dark:text-zinc-200'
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

          {!isCancelled && !isRevealed ? (
            <div className="mt-3 space-y-2">
              <div className="flex flex-wrap gap-1.5">
                {QUICK_CHAT_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    disabled={sendingChat}
                    onClick={() => void sendMessageText(chip)}
                    className="min-h-[30px] rounded-lg border border-zinc-200/80 bg-zinc-50 px-2.5 text-[11px] font-bold text-zinc-700 transition-colors hover:border-[var(--aftloz-accent)] hover:text-[var(--aftloz-accent)] disabled:opacity-50 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)] dark:text-zinc-300"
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
                  className="min-h-[44px] flex-1 rounded-xl border border-zinc-200/80 bg-zinc-50 px-3.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[var(--aftloz-accent)] focus:outline-none dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)] dark:text-zinc-100"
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
