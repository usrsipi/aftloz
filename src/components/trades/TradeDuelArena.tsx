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
    <section
      aria-label="1v1 Trade Duel Arena"
      className="flex flex-col gap-3 lg:h-[calc(100dvh-6rem)] lg:overflow-hidden"
    >
      {/* Compact Top Arena Header + Integrated 3-Step Stage Bar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-zinc-200/80 bg-white px-3.5 py-2.5 dark:border-amber-500/20 dark:bg-[#0B0A0E]">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            className="flex min-h-[36px] items-center gap-1.5 rounded-xl border border-zinc-200/80 bg-zinc-50 px-2.5 text-xs font-bold text-zinc-700 hover:bg-zinc-100 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)] dark:text-zinc-200 dark:hover:bg-white/[0.06]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back</span>
          </button>

          <div
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border"
            style={{
              borderColor: `${activeThemeMeta.accentHex}66`,
              backgroundColor: `${activeThemeMeta.accentHex}1A`,
              color: activeThemeMeta.accentHex,
            }}
          >
            <Swords className="h-4 w-4" />
          </div>

          <div className="min-w-0">
            <h2 className="truncate font-display text-sm font-extrabold text-zinc-900 dark:text-white">
              1v1 Trade Duel
            </h2>
            <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
              {getDisplayName(room.requesterProfile)} vs{' '}
              {getDisplayName(room.ownerProfile)}
            </p>
          </div>
        </div>

        {/* Compact 3-Step Stage Pill Bar */}
        <div className="flex items-center gap-1 rounded-xl border border-zinc-200/80 bg-zinc-100 p-1 dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]">
          {[
            {num: '1', label: 'Sample', active: isSampling, done: isVault || isRevealed},
            {num: '2', label: 'Vault', active: isVault, done: isRevealed},
            {num: '3', label: 'Reveal', active: isRevealed, done: isRevealed},
          ].map((step) => (
            <div
              key={step.num}
              className={`flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-bold transition-colors ${
                step.active
                  ? 'aftloz-accent-soft border'
                  : step.done
                    ? 'border border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border border-transparent text-zinc-400 dark:text-zinc-500'
              }`}
            >
              <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-black/10 font-mono text-[9px] font-extrabold dark:bg-white/10">
                {step.done && !step.active ? <Check className="h-2.5 w-2.5" /> : step.num}
              </span>
              <span className="hidden sm:inline">{step.label}</span>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {countdown ? (
            <span className="inline-flex items-center gap-1 rounded-lg border border-amber-500/45 bg-amber-500/12 px-2.5 py-1 font-mono text-[11px] font-bold tabular-nums text-amber-700 dark:text-amber-300">
              <Clock className="h-3 w-3" />
              <span>{countdown}</span>
            </span>
          ) : null}

          <span
            className={`inline-flex items-center rounded-lg border px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wide ${
              isRevealed
                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                : isCancelled
                  ? 'border-red-500/50 bg-red-500/15 text-red-400'
                  : isVault
                    ? 'border-amber-500/50 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    : 'aftloz-accent-soft'
            }`}
          >
            {isRevealed
              ? 'Revealed'
              : isCancelled
                ? 'Cancelled'
                : isVault
                  ? 'Vault Open'
                  : `Offer ${room.attempts_used} / ${MAX_DUEL_OFFERS}`}
          </span>
        </div>
      </div>

      {/* Mobile Instant Toggle: Duel Stage vs Live Chat */}
      <div className="grid shrink-0 grid-cols-2 gap-1.5 rounded-xl border border-zinc-200/80 bg-zinc-100 p-1 lg:hidden dark:border-white/[0.07] dark:bg-[#0B0A0E]">
        <button
          type="button"
          onClick={() => setMobilePane('stage')}
          className={`flex min-h-[38px] items-center justify-center gap-2 rounded-lg text-xs font-bold transition-colors ${
            mobilePane === 'stage'
              ? 'bg-white text-zinc-900 shadow-sm dark:bg-[var(--aftloz-surface)] dark:text-white'
              : 'text-zinc-500 dark:text-zinc-400'
          }`}
        >
          <Swords className="aftloz-accent-text h-3.5 w-3.5" />
          <span>Duel Stage</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setMobilePane('chat');
            setSeenMessageCount(room.messages.length);
          }}
          className={`flex min-h-[38px] items-center justify-center gap-2 rounded-lg text-xs font-bold transition-colors ${
            mobilePane === 'chat'
              ? 'bg-white text-zinc-900 shadow-sm dark:bg-[var(--aftloz-surface)] dark:text-white'
              : 'text-zinc-500 dark:text-zinc-400'
          }`}
        >
          <MessageCircle className="h-3.5 w-3.5 text-amber-400" />
          <span>Live Chat ({room.messages.length})</span>
          {unreadMobileChat > 0 && mobilePane !== 'chat' ? (
            <span className="h-2 w-2 rounded-full bg-red-500" />
          ) : null}
        </button>
      </div>

      {/* Single-Screen Split Arena: Left (~62%) Duel Stage | Right (~38%) Docked Live Chat */}
      <div className="grid min-h-0 flex-1 gap-3.5 lg:grid-cols-[minmax(0,1.62fr)_minmax(300px,1fr)]">
        {/* LEFT (~62%): Duel Cards + Vault + Reveal */}
        <div
          className={`min-h-0 flex-col gap-3 ${
            mobilePane === 'chat' ? 'hidden lg:flex' : 'flex'
          }`}
        >
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-0.5">
            {isCancelled ? (
              <div className="rounded-2xl border border-red-500/40 bg-red-500/10 p-4 text-center">
                <p className="font-display text-sm font-extrabold text-red-400">
                  Trade Duel Cancelled
                </p>
                <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-300">
                  Sealed files were never revealed.
                  {countdown ? ` Room closes in ${countdown}.` : ''}
                </p>
              </div>
            ) : null}

            {/* Stage 3: Deal Sealed Banner + Full Track Reveal */}
            {isRevealed ? (
              <div className="space-y-3">
                <div className="aftloz-duel-celebrate relative overflow-hidden rounded-2xl border border-emerald-400/50 bg-gradient-to-r from-amber-500/15 via-emerald-500/15 to-amber-400/15 p-4">
                  {!prefersReducedMotion ? (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute left-8 top-6"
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

                  <div className="relative z-10 flex items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-400/60 bg-emerald-500/20 text-emerald-500 dark:text-emerald-300">
                      <Handshake className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5">
                        <Sparkles className="h-4 w-4 text-amber-400" />
                        <h3 className="font-display text-base font-black text-zinc-900 dark:text-white">
                          DEAL SEALED — FULL TRACKS UNLOCKED
                        </h3>
                      </div>
                      <p className="text-xs text-zinc-600 dark:text-zinc-300">
                        Stream or download both full-length tracks below.
                        {countdown ? ` Closes in ${countdown}.` : ''}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="grid gap-3 md:grid-cols-2">
                  {/* Post Owner Full Track */}
                  <div className="rounded-2xl border border-emerald-500/35 bg-white p-4 dark:bg-[#0B0A0E]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-md border border-amber-500/45 bg-amber-500/12 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                        Owner Full Track
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-300">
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
                          {getDisplayName(room.ownerProfile)}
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
                        className="aftloz-accent-bg mt-3 flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl px-4 text-xs font-extrabold hover:brightness-110 disabled:opacity-50"
                      >
                        {downloadingKey === 'duel:owner-full' ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Download className="h-4 w-4" />
                        )}
                        <span>Download</span>
                      </button>
                    ) : null}
                  </div>

                  {/* Challenger Full Track */}
                  <div className="rounded-2xl border border-emerald-500/35 bg-white p-4 dark:bg-[#0B0A0E]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="aftloz-accent-soft rounded-md border px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider">
                        Challenger Full Track
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-300">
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
                          {getDisplayName(room.requesterProfile)}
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
                        className="mt-3 flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-xs font-extrabold text-white hover:brightness-110 disabled:opacity-50"
                      >
                        {downloadingKey === 'duel:req-full' ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Download className="h-4 w-4" />
                        )}
                        <span>Download</span>
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>
            ) : null}

            {/* Stage 2: Sealed Full-Track Vault */}
            {isVault ? (
              <div className="rounded-2xl border border-amber-500/35 bg-white p-4 dark:bg-[#0B0A0E]">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-500/40 bg-amber-500/12 text-amber-400">
                    <Lock className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="font-display text-sm font-extrabold text-zinc-900 dark:text-white">
                      Stage 2 · Full-Track Vault
                    </h3>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      Upload full-length files (35 MB max) — both unlock together.
                    </p>
                  </div>
                </div>

                <div className="mt-3.5 grid gap-2.5 sm:grid-cols-2">
                  <div className="rounded-xl border border-zinc-200/80 bg-zinc-50 p-3 dark:border-amber-500/20 dark:bg-[var(--aftloz-surface)]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-bold text-zinc-900 dark:text-white">
                        {getDisplayName(room.ownerProfile)}
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold ${
                          room.owner_vault_ready
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                            : 'bg-zinc-200/70 text-zinc-500 dark:bg-white/[0.06] dark:text-zinc-400'
                        }`}
                      >
                        {room.owner_vault_ready ? 'Sealed 🔒' : 'Waiting'}
                      </span>
                    </div>
                  </div>

                  <div className="rounded-xl border border-zinc-200/80 bg-zinc-50 p-3 dark:border-red-500/20 dark:bg-[var(--aftloz-surface)]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-bold text-zinc-900 dark:text-white">
                        {getDisplayName(room.requesterProfile)}
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold ${
                          room.requester_vault_ready
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                            : 'bg-zinc-200/70 text-zinc-500 dark:bg-white/[0.06] dark:text-zinc-400'
                        }`}
                      >
                        {room.requester_vault_ready ? 'Sealed 🔒' : 'Waiting'}
                      </span>
                    </div>
                  </div>
                </div>

                <form
                  onSubmit={handleSubmitVaultFullTrack}
                  className="mt-3.5 space-y-2.5 border-t border-zinc-200/80 pt-3.5 dark:border-white/[0.07]"
                >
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
                    className="flex min-h-[74px] cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-zinc-300 bg-zinc-50 p-3 text-center transition-colors hover:border-amber-500/60 dark:border-white/[0.12] dark:bg-[var(--aftloz-surface)]"
                  >
                    <UploadCloud className="aftloz-accent-text h-4 w-4" />
                    {vaultFile ? (
                      <p className="mt-1 max-w-full truncate text-xs font-bold text-zinc-900 dark:text-white">
                        {vaultFile.name} ({formatFileSize(vaultFile.size)})
                      </p>
                    ) : (
                      <p className="mt-1 text-xs font-bold text-zinc-700 dark:text-zinc-300">
                        Pick full audio or video (35 MB max)
                      </p>
                    )}
                  </label>

                  <input
                    type="text"
                    maxLength={120}
                    value={vaultTitle}
                    onChange={(e) => setVaultTitle(e.target.value)}
                    placeholder="Full track title..."
                    className="min-h-[40px] w-full rounded-xl border border-zinc-200/80 bg-zinc-50 px-3 text-xs text-zinc-900 focus:border-[var(--aftloz-accent)] focus:outline-none dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)] dark:text-zinc-100"
                  />

                  {vaultProgress !== null ? (
                    <div className="aftloz-accent-soft rounded-xl border p-2">
                      <div className="flex items-center justify-between text-[11px] font-bold">
                        <span>Uploading...</span>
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
                      className="aftloz-accent-bg flex min-h-[40px] flex-1 items-center justify-center gap-2 rounded-xl px-4 text-xs font-extrabold hover:brightness-110 disabled:opacity-50"
                    >
                      {submittingVault ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Lock className="h-4 w-4" />
                      )}
                      <span>
                        {submittingVault
                          ? 'Sealing...'
                          : myVaultReady
                            ? 'Replace Sealed Track'
                            : 'Lock in Vault'}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={cancelBusy}
                      onClick={() => void handleToggleCancel()}
                      className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border px-3.5 text-xs font-bold transition-colors disabled:opacity-50 ${
                        myCancelVote
                          ? 'border-red-500 bg-red-500/15 text-red-400'
                          : 'border-zinc-200/80 bg-zinc-50 text-zinc-600 hover:border-red-500/50 hover:text-red-400 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)] dark:text-zinc-300'
                      }`}
                    >
                      <XCircle className="h-4 w-4" />
                      <span>
                        {myCancelVote
                          ? 'Cancel Voted'
                          : partnerCancelVote
                            ? 'Confirm Cancel'
                            : 'Cancel'}
                      </span>
                    </button>
                  </div>

                  {myVaultReady && !partnerVaultReady ? (
                    <p className="text-center text-[11px] font-semibold text-amber-500 dark:text-amber-300">
                      Waiting for {getDisplayName(partnerProfile)}...
                    </p>
                  ) : null}
                </form>
              </div>
            ) : null}

            {/* Stage 1: Side-by-Side Obsidian VS Duel Cards */}
            {!isVault && !isRevealed ? (
              <div className="grid gap-3 md:grid-cols-2">
                {/* Owner Slot Card (Volcanic Gold border) */}
                <div className="rounded-2xl border border-amber-500/35 bg-white p-3.5 dark:bg-[#0B0A0E]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-md border border-amber-500/45 bg-amber-500/12 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                      Owner Slot
                    </span>

                    <span
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold ${
                        room.owner_lock_in
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                          : room.owner_cancel
                            ? 'bg-red-500/15 text-red-400'
                            : 'bg-zinc-100 text-zinc-500 dark:bg-white/[0.06] dark:text-zinc-400'
                      }`}
                    >
                      {room.owner_lock_in
                        ? 'Liked ✓'
                        : room.owner_cancel
                          ? 'Cancel Voted'
                          : 'Sampling'}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      room.ownerProfile?.username &&
                      onNavigateToProfile(room.ownerProfile.username)
                    }
                    className="mt-2.5 flex items-center gap-2 text-left hover:opacity-85"
                  >
                    <UserAvatar
                      username={room.ownerProfile?.username}
                      avatarUrl={room.ownerProfile?.avatar_url}
                      isOwner={room.ownerProfile?.is_owner === true}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-extrabold text-zinc-900 dark:text-white">
                          {getDisplayName(room.ownerProfile)}
                        </span>
                        <ProviderBadge provider={room.ownerProfile?.provider} compact />
                      </div>
                    </div>
                  </button>

                  <div className="mt-3 rounded-xl border border-zinc-200/80 bg-zinc-50 p-3 dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex min-w-0 items-center gap-1.5">
                        {room.targetTrack?.media_type === 'video' ? (
                          <FileVideo className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                        ) : (
                          <FileAudio className="aftloz-accent-text h-3.5 w-3.5 shrink-0" />
                        )}
                        <p className="truncate text-xs font-extrabold text-zinc-900 dark:text-white">
                          {room.targetTrack?.title ?? 'Target Demo'}
                        </p>
                      </div>

                      <div className="flex items-center gap-1">
                        {room.targetTrack?.genre ? (
                          <span className="rounded-md border border-zinc-200/80 bg-white px-1.5 py-0.5 text-[10px] font-bold text-zinc-600 dark:border-white/[0.08] dark:bg-[#0B0A0E] dark:text-zinc-300">
                            {room.targetTrack.genre}
                          </span>
                        ) : null}
                        {isTargetUndetermined && room.targetTrack ? (
                          <button
                            type="button"
                            onClick={handleOpenSuggestTargetGenre}
                            className="inline-flex items-center gap-1 rounded-md border border-amber-500/45 bg-amber-500/12 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-700 dark:text-amber-300"
                          >
                            <Tag className="h-2.5 w-2.5" />
                            <span>Tag</span>
                          </button>
                        ) : null}
                      </div>
                    </div>

                    {room.targetTrack?.audio_url ? (
                      <div className="mt-2.5">
                        {room.targetTrack.media_type === 'video' ? (
                          <VideoSnippetPlayer
                            trackId={room.targetTrack.id}
                            videoUrl={room.targetTrack.audio_url}
                            initialDurationSeconds={null}
                            title={room.targetTrack.title}
                          />
                        ) : (
                          <WaveformPlayer
                            trackId={room.targetTrack.id}
                            audioUrl={room.targetTrack.audio_url}
                            initialDurationSeconds={null}
                            trackTitle={room.targetTrack.title}
                          />
                        )}
                      </div>
                    ) : (
                      <p className="mt-2 text-xs text-zinc-500">Demo unavailable.</p>
                    )}
                  </div>
                </div>

                {/* Challenger Slot Card (Crimson border + Offer X / 10) */}
                <div className="rounded-2xl border border-red-500/30 bg-white p-3.5 dark:bg-[#0B0A0E]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="rounded-md border border-red-500/40 bg-red-500/12 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-red-500 dark:text-red-400">
                        Challenger
                      </span>
                      <span className="rounded-md bg-zinc-100 px-2 py-0.5 font-mono text-[10px] font-extrabold tabular-nums text-zinc-700 dark:bg-white/[0.06] dark:text-zinc-200">
                        Offer {room.attempts_used} / {MAX_DUEL_OFFERS}
                      </span>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold ${
                        room.requester_lock_in
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                          : room.requester_cancel
                            ? 'bg-red-500/15 text-red-400'
                            : 'bg-zinc-100 text-zinc-500 dark:bg-white/[0.06] dark:text-zinc-400'
                      }`}
                    >
                      {room.requester_lock_in
                        ? 'Liked ✓'
                        : room.requester_cancel
                          ? 'Cancel Voted'
                          : 'Sampling'}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      room.requesterProfile?.username &&
                      onNavigateToProfile(room.requesterProfile.username)
                    }
                    className="mt-2.5 flex items-center gap-2 text-left hover:opacity-85"
                  >
                    <UserAvatar
                      username={room.requesterProfile?.username}
                      avatarUrl={room.requesterProfile?.avatar_url}
                      isOwner={room.requesterProfile?.is_owner === true}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-extrabold text-zinc-900 dark:text-white">
                          {getDisplayName(room.requesterProfile)}
                        </span>
                        <ProviderBadge
                          provider={room.requesterProfile?.provider}
                          compact
                        />
                      </div>
                    </div>
                  </button>

                  {/* Submitted Offers */}
                  <div className="mt-3 max-h-[250px] space-y-2 overflow-y-auto pr-0.5">
                    {room.offers.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-zinc-300 bg-zinc-50 p-3.5 text-center dark:border-white/[0.1] dark:bg-[var(--aftloz-surface)]">
                        <p className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                          No demo offers yet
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
                            className={`rounded-xl border p-2.5 ${
                              isSelectedAccepted
                                ? 'border-emerald-500/55 bg-emerald-500/8'
                                : offer.status === 'rejected'
                                  ? 'border-zinc-200/70 bg-zinc-50/70 opacity-65 dark:border-white/[0.06] dark:bg-[var(--aftloz-surface)]'
                                  : 'border-zinc-200/80 bg-zinc-50 dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex min-w-0 items-center gap-1.5">
                                <span className="rounded bg-zinc-200 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-zinc-700 dark:bg-white/[0.08] dark:text-zinc-300">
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
                                className={`rounded px-1.5 py-0.5 text-[10px] font-extrabold uppercase ${
                                  isSelectedAccepted
                                    ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-300'
                                    : offer.status === 'rejected'
                                      ? 'bg-red-500/15 text-red-400'
                                      : 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                                }`}
                              >
                                {isSelectedAccepted ? 'Accepted' : offer.status}
                              </span>
                            </div>

                            <div className="mt-2">
                              {offer.media_type === 'video' ? (
                                <VideoSnippetPlayer
                                  trackId={offer.id}
                                  videoUrl={offer.media_url}
                                  initialDurationSeconds={null}
                                  title={offer.title}
                                />
                              ) : (
                                <WaveformPlayer
                                  trackId={offer.id}
                                  audioUrl={offer.media_url}
                                  initialDurationSeconds={null}
                                  trackTitle={offer.title}
                                />
                              )}
                            </div>

                            {isPostOwner &&
                            isSampling &&
                            offer.status === 'pending' ? (
                              <div className="mt-2 flex gap-2">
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
                                  className="flex min-h-[34px] flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-500 px-3 text-xs font-extrabold text-white hover:brightness-110 disabled:opacity-50"
                                >
                                  {reviewing ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <Check className="h-3.5 w-3.5" />
                                  )}
                                  <span>Like Demo</span>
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
                                  className="flex min-h-[34px] items-center justify-center gap-1 rounded-lg border border-zinc-300 bg-white px-3 text-xs font-bold text-zinc-700 hover:border-red-500/50 hover:text-red-400 disabled:opacity-50 dark:border-white/[0.08] dark:bg-[#0B0A0E] dark:text-zinc-200"
                                >
                                  <X className="h-3.5 w-3.5" />
                                  <span>Pass / Swap</span>
                                </button>
                              </div>
                            ) : null}
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* Requester Compact Offer Uploader */}
                  {isRequester && isSampling ? (
                    room.attempts_used >= MAX_DUEL_OFFERS ? (
                      <div className="mt-3 rounded-xl border border-red-500/35 bg-red-500/10 p-2.5 text-center text-xs font-bold text-red-400">
                        {MAX_DUEL_OFFERS} / {MAX_DUEL_OFFERS} offers used
                      </div>
                    ) : (
                      <form
                        onSubmit={handleSubmitOffer}
                        className="mt-3 space-y-2 border-t border-zinc-200/80 pt-3 dark:border-white/[0.07]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-extrabold text-zinc-800 dark:text-zinc-200">
                            Offer {room.attempts_used + 1} / {MAX_DUEL_OFFERS}
                          </span>
                          <div className="inline-flex rounded-lg border border-zinc-200/80 bg-zinc-100 p-0.5 dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]">
                            <button
                              type="button"
                              onClick={() => setOfferSource('upload')}
                              className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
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
                              className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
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
                          <div className="space-y-2">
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
                              className="flex min-h-[54px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-zinc-300 bg-zinc-50 px-3 text-center transition-colors hover:border-amber-500/60 dark:border-white/[0.1] dark:bg-[var(--aftloz-surface)]"
                            >
                              <UploadCloud className="aftloz-accent-text h-4 w-4 shrink-0" />
                              <span className="truncate text-xs font-bold text-zinc-700 dark:text-zinc-200">
                                {uploadFile
                                  ? `${uploadFile.name} (${formatFileSize(uploadFile.size)})`
                                  : 'Pick 1:00 demo (max 35 MB)'}
                              </span>
                            </label>

                            <input
                              type="text"
                              maxLength={120}
                              value={uploadTitle}
                              onChange={(e) => setUploadTitle(e.target.value)}
                              placeholder="Demo title..."
                              className="min-h-[36px] w-full rounded-xl border border-zinc-200/80 bg-zinc-50 px-3 text-xs text-zinc-900 focus:border-[var(--aftloz-accent)] focus:outline-none dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)] dark:text-zinc-100"
                            />

                            {uploadProgress !== null ? (
                              <div className="aftloz-accent-soft rounded-lg border px-2.5 py-1.5">
                                <div className="flex items-center justify-between text-[10px] font-bold">
                                  <span>Uploading...</span>
                                  <span className="font-mono tabular-nums">
                                    {uploadProgress}%
                                  </span>
                                </div>
                                <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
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
                            <Loader2 className="aftloz-accent-text h-3.5 w-3.5 animate-spin" />
                            <span>Loading...</span>
                          </div>
                        ) : myDemos.length === 0 ? (
                          <p className="text-xs text-zinc-500">No posted demos yet.</p>
                        ) : (
                          <div className="max-h-28 space-y-1 overflow-y-auto pr-1">
                            {myDemos.map((d) => {
                              const selected = selectedLibraryId === d.id;
                              return (
                                <button
                                  key={d.id}
                                  type="button"
                                  onClick={() => setSelectedLibraryId(d.id)}
                                  className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs ${
                                    selected
                                      ? 'aftloz-accent-soft'
                                      : 'border-zinc-200/80 bg-zinc-50 dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]'
                                  }`}
                                >
                                  <span className="truncate font-bold text-zinc-900 dark:text-white">
                                    {d.title}
                                  </span>
                                  {selected ? (
                                    <CheckCircle2 className="aftloz-accent-text h-3.5 w-3.5 shrink-0" />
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
                          className="aftloz-accent-bg flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-extrabold hover:brightness-110 disabled:opacity-50"
                        >
                          {submittingOffer ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Send className="h-3.5 w-3.5" />
                          )}
                          <span>{submittingOffer ? 'Sending...' : 'Swap / Send Offer'}</span>
                        </button>
                      </form>
                    )
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>

          {/* Pinned Minimal Stage 1 Action Bar */}
          {isSampling ? (
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-zinc-200/80 bg-white px-4 py-2.5 dark:border-amber-500/20 dark:bg-[#0B0A0E]">
              <div className="flex items-center gap-2 text-xs font-bold text-zinc-700 dark:text-zinc-300">
                <ShieldCheck className="aftloz-accent-text h-4 w-4 shrink-0" />
                <span>
                  {(room.requester_lock_in ? 1 : 0) + (room.owner_lock_in ? 1 : 0)} / 2
                  Approved
                </span>
                <span className="hidden text-[11px] font-medium text-zinc-500 sm:inline">
                  {!room.accepted_offer_id
                    ? '· Accept an offer first'
                    : partnerLockedIn && !myLockedIn
                      ? '· Partner liked!'
                      : myLockedIn && !partnerLockedIn
                        ? '· Waiting for partner'
                        : '· Mutual Like opens Vault'}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={lockBusy || (!myLockedIn && !room.accepted_offer_id)}
                  onClick={() => void handleToggleLockIn()}
                  className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-extrabold transition-all disabled:cursor-not-allowed disabled:opacity-45 ${
                    myLockedIn
                      ? 'border border-emerald-400/60 bg-emerald-500/20 text-emerald-600 dark:text-emerald-300'
                      : 'aftloz-accent-bg shadow-md hover:brightness-110'
                  }`}
                >
                  {lockBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Check className="h-3.5 w-3.5" />
                  )}
                  <span>{myLockedIn ? 'Liked ✓' : 'Like Demo'}</span>
                </button>

                <button
                  type="button"
                  disabled={cancelBusy}
                  onClick={() => void handleToggleCancel()}
                  className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border px-3.5 text-xs font-bold transition-colors disabled:opacity-50 ${
                    myCancelVote
                      ? 'border-red-500 bg-red-500/15 text-red-400'
                      : 'border-zinc-200/80 bg-zinc-50 text-zinc-600 hover:border-red-500/50 hover:text-red-400 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)] dark:text-zinc-300'
                  }`}
                >
                  {cancelBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {myCancelVote
                      ? 'Cancel Voted'
                      : partnerCancelVote
                        ? 'Confirm Cancel'
                        : 'Cancel'}
                  </span>
                </button>
              </div>
            </div>
          ) : null}
        </div>

        {/* RIGHT (~38%): Docked Self-Contained Live Duel Chat */}
        <aside
          aria-label="Live Duel Chat"
          className={`min-h-0 flex-col rounded-2xl border border-zinc-200/80 bg-white p-3.5 dark:border-white/[0.08] dark:bg-[#0B0A0E] lg:h-full ${
            mobilePane === 'stage' ? 'hidden lg:flex' : 'flex h-[460px]'
          }`}
        >
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-zinc-200/80 pb-2.5 dark:border-white/[0.07]">
            <div className="flex items-center gap-2">
              <MessageCircle className="aftloz-accent-text h-4 w-4" />
              <h3 className="font-display text-xs font-extrabold uppercase tracking-wider text-zinc-900 dark:text-white">
                Live Duel Chat
              </h3>
            </div>
            <span className="rounded-md bg-zinc-100 px-2 py-0.5 font-mono text-[10px] font-bold tabular-nums text-zinc-500 dark:bg-white/[0.06] dark:text-zinc-300">
              {room.messages.length}
            </span>
          </div>

          <div className="mt-2.5 min-h-0 flex-1 space-y-2.5 overflow-y-auto rounded-xl border border-zinc-200/80 bg-zinc-50 p-3 dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]">
            {room.messages.length === 0 ? (
              <p className="py-10 text-center text-xs text-zinc-500 dark:text-zinc-400">
                Discuss demos or swaps live.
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
                          : 'border border-zinc-200/80 bg-white text-zinc-800 dark:border-white/[0.07] dark:bg-[#0B0A0E] dark:text-zinc-200'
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
            <div className="mt-2.5 shrink-0 space-y-2">
              <div className="flex flex-wrap gap-1.5">
                {QUICK_CHAT_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    disabled={sendingChat}
                    onClick={() => void sendMessageText(chip)}
                    className="min-h-[28px] rounded-lg border border-zinc-200/80 bg-zinc-50 px-2.5 text-[11px] font-bold text-zinc-700 transition-colors hover:border-[var(--aftloz-accent)] hover:text-[var(--aftloz-accent)] disabled:opacity-50 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)] dark:text-zinc-300"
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
                  className="min-h-[40px] flex-1 rounded-xl border border-zinc-200/80 bg-zinc-50 px-3 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[var(--aftloz-accent)] focus:outline-none dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)] dark:text-zinc-100"
                />
                <button
                  type="submit"
                  disabled={sendingChat || !chatText.trim()}
                  className="aftloz-accent-bg flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-xl px-3.5 text-xs font-extrabold hover:brightness-110 disabled:opacity-50"
                >
                  {sendingChat ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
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
