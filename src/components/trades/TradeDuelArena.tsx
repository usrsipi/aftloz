import {
  AlertTriangle,
  ArrowLeft,
  ArrowLeftRight,
  Check,
  CheckCircle2,
  Download,
  Eye,
  FileAudio,
  FileVideo,
  Gift,
  Handshake,
  Loader2,
  Lock,
  MessageCircle,
  Pencil,
  RefreshCw,
  Scissors,
  Send,
  Share2,
  ShieldCheck,
  Tag,
  Unlock,
  UploadCloud,
  X,
  XCircle,
} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import {useTheme} from '../../context/ThemeContext';
import {useToast} from '../../context/ToastContext';
import {isEmbedMediaType, parseExternalEmbedUrl} from '../../lib/embedMedia';
import {formatAudioTime, formatFileSize, formatRelativeTime} from '../../lib/formatters';
import {getDisplayName} from '../../lib/profileDisplay';
import {playRewardSound} from '../../lib/rewardSound';
import {canConnectRealtime, getSupabaseClient} from '../../lib/supabase';
import {
  AUDIO_EXTENSION_REGEX,
  buildAutoTitleFromFilename,
  MAX_SNIPPET_SECONDS,
  VIDEO_EXTENSION_REGEX,
} from '../../lib/validation';
import {genreService} from '../../services/genreService';
import {klipyAnalytics} from '../../services/klipyService';
import {downloadMediaFile, tradeService} from '../../services/tradeService';
import {tradezService} from '../../services/tradezService';
import {uploadService} from '../../services/uploadService';
import {
  DEFAULT_GENRES,
  UNDETERMINED_GENRE,
  type AuthProviderType,
  type CloudinaryUploadResult,
  type KlipyMediaType,
  type MediaType,
  type ProfileSummary,
  type TrackWithDetails,
  type TradeRoomMessageRecord,
  type TradeRoomStage,
  type TradeRoomWithDetails,
} from '../../types/database';
import {KlipyPicker, type SelectedKlipyMedia} from '../interactions/KlipyPicker';
import {RichMediaAttachment} from '../interactions/RichMediaAttachment';
import {ProviderBadge} from '../layout/ProviderBadge';
import {UserAvatar} from '../layout/UserAvatar';
import {AudioTrimStudio} from '../tradez/AudioTrimStudio';
import {EmbedPlayerCard} from '../tradez/EmbedPlayerCard';
import {SuggestGenreModal} from '../tradez/SuggestGenreModal';
import {VideoSnippetPlayer} from '../tradez/VideoSnippetPlayer';
import {VideoTrimStudio} from '../tradez/VideoTrimStudio';
import {WaveformPlayer} from '../tradez/WaveformPlayer';
import {VerifyVaultPlayer} from './VerifyVaultPlayer';

interface TradeDuelArenaProps {
  room: TradeRoomWithDetails;
  userId: string | null;
  provider: AuthProviderType | null;
  isOwnerActor?: boolean;
  isTimedOut?: boolean;
  onBack: () => void;
  onNavigateToProfile: (username: string) => void;
  onRoomUpdated: (room: TradeRoomWithDetails) => void;
  onTradeCompleted?: () => void;
}


const QUICK_CHAT_CHIPS = [
  '🔥 Fire',
  '🔊 Hard',
  'Swap?',
  'Send Another',
] as const;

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
  if (room.stage === 'verify') return 'verify';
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
  isTimedOut = false,
  onBack,
  onNavigateToProfile,
  onRoomUpdated,
  onTradeCompleted,
}: TradeDuelArenaProps) {
  const {activeThemeMeta} = useTheme();
  const {showError, showSuccess} = useToast();

  const [room, setRoom] = useState<TradeRoomWithDetails>(initialRoom);
  const [partnerInRoom, setPartnerInRoom] = useState(false);
  const [ownerInRoom, setOwnerInRoom] = useState(false);
  const [requesterInRoom, setRequesterInRoom] = useState(false);
  const [stageTransitionLabel, setStageTransitionLabel] = useState<string | null>(null);
  const [viewingStage, setViewingStage] = useState<TradeRoomStage | null>(null);
  const [editingRoomName, setEditingRoomName] = useState(false);
  const [roomNameDraft, setRoomNameDraft] = useState(initialRoom.room_name ?? '');
  const [savingRoomName, setSavingRoomName] = useState(false);
  const [mobilePane, setMobilePane] = useState<'stage' | 'chat'>('stage');
  const [seenMessageCount, setSeenMessageCount] = useState(
    initialRoom.messages.length,
  );
  const [optimisticMessages, setOptimisticMessages] = useState<
    TradeRoomMessageRecord[]
  >([]);
  const [copiedTradeLink, setCopiedTradeLink] = useState(false);

  // Step 1 short-demo offer state (<=20s direct or trimmed)
  const [offerSource, setOfferSource] = useState<'upload' | 'library'>('upload');
  const [myDemos, setMyDemos] = useState<TrackWithDetails[]>([]);
  const [loadingLibrary, setLoadingLibrary] = useState(false);
  const [selectedLibraryId, setSelectedLibraryId] = useState('');

  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadMediaType, setUploadMediaType] = useState<MediaType>('audio');
  const [uploadTitle, setUploadTitle] = useState('');
  const [snippetDuration, setSnippetDuration] = useState<number | null>(null);
  const [trimmedAsset, setTrimmedAsset] = useState<CloudinaryUploadResult | null>(null);
  const [cropAudioFile, setCropAudioFile] = useState<File | null>(null);
  const [cropAudioDur, setCropAudioDur] = useState<number | null>(null);
  const [cropVideoFile, setCropVideoFile] = useState<File | null>(null);
  const [cropVideoDur, setCropVideoDur] = useState<number | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [submittingOffer, setSubmittingOffer] = useState(false);

  // Step 2 Full-Track Vault upload state (both creators must upload > Step 1 duration)
  const [vaultFile, setVaultFile] = useState<File | null>(null);
  const [vaultMediaType, setVaultMediaType] = useState<MediaType>('audio');
  const [vaultTitle, setVaultTitle] = useState('');
  const [vaultDuration, setVaultDuration] = useState<number | null>(null);
  const [vaultUploadPct, setVaultUploadPct] = useState<number | null>(null);
  const [vaultUploading, setVaultUploading] = useState(false);

  // Step 3 Verify Vault confirm / report fake state
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [reportBusy, setReportBusy] = useState(false);
  const [justUnlocked, setJustUnlocked] = useState(false);

  const [reviewingOfferId, setReviewingOfferId] = useState<string | null>(null);
  const [lockBusy, setLockBusy] = useState(false);
  const [endBusy, setEndBusy] = useState(false);
  const [confirmEndTrade, setConfirmEndTrade] = useState(false);
  const [nudging, setNudging] = useState(false);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);

  const [chatText, setChatText] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [showKlipyPicker, setShowKlipyPicker] = useState(false);
  const [attachedMedia, setAttachedMedia] = useState<SelectedKlipyMedia | null>(null);

  const [approvedGenres, setApprovedGenres] = useState<string[]>([
    ...DEFAULT_GENRES,
  ]);
  const [suggestingGenreTrack, setSuggestingGenreTrack] =
    useState<TrackWithDetails | null>(null);
  const [freeOfferOpen, setFreeOfferOpen] = useState(false);
  const [freeOfferFile, setFreeOfferFile] = useState<File | null>(null);
  const [freeOfferMediaType, setFreeOfferMediaType] = useState<MediaType>('audio');
  const [freeOfferTitle, setFreeOfferTitle] = useState('');
  const [freeOfferDuration, setFreeOfferDuration] = useState<number | null>(null);
  const [freeOfferPct, setFreeOfferPct] = useState<number | null>(null);
  const [freeOfferBusy, setFreeOfferBusy] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const vaultFileInputRef = useRef<HTMLInputElement | null>(null);
  const freeOfferInputRef = useRef<HTMLInputElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const broadcastChannelRef = useRef<ReturnType<
    ReturnType<typeof getSupabaseClient>['channel']
  > | null>(null);
  const prevStageRef = useRef<TradeRoomStage>(getEffectiveStage(initialRoom));
  const notifiedCompletedRef = useRef(
    initialRoom.status === 'completed' || initialRoom.stage === 'revealed',
  );
  const onTradeCompletedRef = useRef(onTradeCompleted);
  onTradeCompletedRef.current = onTradeCompleted;

  useEffect(() => {
    setRoom(initialRoom);
  }, [initialRoom]);

  useEffect(() => {
    setOptimisticMessages([]);
    setJustUnlocked(false);
    setStageTransitionLabel(null);
    setViewingStage(null);
    setEditingRoomName(false);
    setRoomNameDraft(initialRoom.room_name ?? '');
    setReportOpen(false);
    setReportReason('');
    setVaultFile(null);
    setVaultDuration(null);
    setVaultUploadPct(null);
    setFreeOfferOpen(false);
    setFreeOfferFile(null);
    setFreeOfferDuration(null);
    setFreeOfferPct(null);
    setPartnerInRoom(false);
    prevStageRef.current = getEffectiveStage(initialRoom);
    notifiedCompletedRef.current =
      initialRoom.status === 'completed' || initialRoom.stage === 'revealed';
  }, [initialRoom.id]);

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
      const fresh = await tradeService.fetchTradeRoomById(
        room.id,
        userId ?? undefined,
        provider ?? undefined,
      );
      if (!fresh) return;
      setRoom(fresh);
      onRoomUpdated(fresh);
    } catch {
      // Non-fatal
    }
  }, [room.id, userId, provider, onRoomUpdated]);

  useEffect(() => {
    return tradeService.subscribeToSingleRoomRealtime(room.id, () => {
      void refreshRoom();
    });
  }, [room.id, refreshRoom]);

  const isTerminalStage =
    room.status === 'cancelled' ||
    room.stage === 'cancelled' ||
    room.status === 'completed' ||
    room.stage === 'revealed';

  useEffect(() => {
    if (isTerminalStage) return;
    const pollId = window.setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void refreshRoom();
      }
    }, 3500);
    return () => window.clearInterval(pollId);
  }, [isTerminalStage, refreshRoom]);

  // 0ms Broadcast channel for live trade chat
  useEffect(() => {
    if (!canConnectRealtime()) return;
    try {
      const supabase = getSupabaseClient();
      const channel = supabase
        .channel(`trade-chat-${room.id}`)
        .on('broadcast', {event: 'chat_message'}, (payload) => {
          const incoming = payload.payload as TradeRoomMessageRecord | undefined;
          if (!incoming || !incoming.id || (!incoming.body && !incoming.media_url)) return;
          if (
            userId &&
            provider &&
            incoming.sender_id === userId &&
            incoming.sender_provider === provider
          ) {
            return;
          }
          setOptimisticMessages((prev) =>
            prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming],
          );
        })
        .subscribe();

      broadcastChannelRef.current = channel;
      return () => {
        broadcastChannelRef.current = null;
        try {
          void supabase.removeChannel(channel);
        } catch {
          // Ignore cleanup errors
        }
      };
    } catch {
      return;
    }
  }, [room.id, userId, provider]);

  // Supabase Realtime Presence so both users see ● In room now vs Away
  useEffect(() => {
    if (!canConnectRealtime() || !userId || !provider) return;
    try {
      const supabase = getSupabaseClient();
      const partnerId =
        room.owner_id === userId && room.owner_provider === provider
          ? room.requester_id
          : room.owner_id;
      const partnerProvider =
        room.owner_id === userId && room.owner_provider === provider
          ? room.requester_provider
          : room.owner_provider;

      const presenceChannel = supabase.channel(`trade-room-presence:${room.id}`, {
        config: {presence: {key: `${userId}:${provider}`}},
      });

      const syncPartner = () => {
        const state = presenceChannel.presenceState() as Record<
          string,
          Array<{userId?: string; provider?: string}>
        >;
        const entries = Object.values(state).flat();
        const ownerKey = `${room.owner_id}:${room.owner_provider}`;
        const requesterKey = `${room.requester_id}:${room.requester_provider}`;
        const ownerHere = Boolean(
          state[ownerKey]?.length ||
            entries.some(
              (e) => e.userId === room.owner_id && e.provider === room.owner_provider,
            ),
        );
        const requesterHere = Boolean(
          state[requesterKey]?.length ||
            entries.some(
              (e) =>
                e.userId === room.requester_id && e.provider === room.requester_provider,
            ),
        );
        const targetKey = `${partnerId}:${partnerProvider}`;
        const found = Boolean(
          state[targetKey]?.length ||
            entries.some(
              (entry) =>
                entry.userId === partnerId && entry.provider === partnerProvider,
            ),
        );
        setOwnerInRoom(ownerHere);
        setRequesterInRoom(requesterHere);
        setPartnerInRoom(found);
      };

      presenceChannel
        .on('presence', {event: 'sync'}, syncPartner)
        .on('presence', {event: 'join'}, syncPartner)
        .on('presence', {event: 'leave'}, syncPartner)
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            void presenceChannel.track({userId, provider, joinedAt: Date.now()});
          }
        });

      return () => {
        setPartnerInRoom(false);
        setOwnerInRoom(false);
        setRequesterInRoom(false);
        try {
          void supabase.removeChannel(presenceChannel);
        } catch {
          // Ignore cleanup errors
        }
      };
    } catch {
      return;
    }
  }, [room.id, room.owner_id, room.owner_provider, room.requester_id, room.requester_provider, userId, provider]);

  const stage = getEffectiveStage(room);
  const isCancelled = stage === 'cancelled';
  const isRevealed = stage === 'revealed';
  const isVerify = stage === 'verify';
  const isVault = stage === 'vault';
  const isSampling = stage === 'sampling';

  // Reset preview override whenever the live stage advances
  useEffect(() => {
    setViewingStage(null);
  }, [stage]);

  // Brief transition card + celebration sound when advancing between steps (never hangs)
  useEffect(() => {
    const prev = prevStageRef.current;
    if (prev !== stage && stage !== 'cancelled') {
      if (stage === 'revealed') {
        setStageTransitionLabel(null);
        setJustUnlocked(true);
        if (!notifiedCompletedRef.current) {
          notifiedCompletedRef.current = true;
          playRewardSound('trade');
          onTradeCompletedRef.current?.();
        }
        void refreshRoom();
      } else {
        const labelMap: Record<TradeRoomStage, string> = {
          sampling: 'Opening Sample Room…',
          vault: 'Opening Full-Track Vault…',
          verify: 'Preparing 5s Verification Slices…',
          revealed: 'Unlocking Full Tracks…',
          cancelled: 'Closing room…',
        };
        setStageTransitionLabel(labelMap[stage]);
      }
      prevStageRef.current = stage;
      return;
    }
    if (stage === 'revealed' && stageTransitionLabel) {
      setStageTransitionLabel(null);
    }
    prevStageRef.current = stage;
  }, [stage, refreshRoom, stageTransitionLabel]);

  // Unconditional failsafe: always clear stageTransitionLabel within 480ms
  useEffect(() => {
    if (!stageTransitionLabel) return;
    const timer = window.setTimeout(() => {
      setStageTransitionLabel(null);
    }, 480);
    return () => window.clearTimeout(timer);
  }, [stageTransitionLabel]);

  const isRequester = Boolean(
    userId &&
      provider &&
      room.requester_id === userId &&
      room.requester_provider === provider,
  );
  const isPostOwner = Boolean(
    userId &&
      provider &&
      room.owner_id === userId &&
      room.owner_provider === provider,
  );
  const isParticipant = isRequester || isPostOwner;

  // Persist last-seen timestamps on mount, heartbeat, and leave
  useEffect(() => {
    if (!userId || !provider || !isParticipant) return;
    void tradeService.touchRoomLastSeen({room, userId, provider});
    const heartbeat = window.setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void tradeService.touchRoomLastSeen({room, userId, provider});
      }
    }, 30_000);
    return () => {
      window.clearInterval(heartbeat);
      void tradeService.touchRoomLastSeen({room, userId, provider});
    };
  }, [room.id, userId, provider, isParticipant]);

  const displayMessages = useMemo(() => {
    if (optimisticMessages.length === 0) return room.messages;
    const persistedIds = new Set(room.messages.map((m) => m.id));
    const filteredOptimistic = optimisticMessages.filter((opt) => {
      if (persistedIds.has(opt.id)) return false;
      const optTime = new Date(opt.created_at).getTime();
      const matchedPersisted = room.messages.some(
        (m) =>
          m.sender_id === opt.sender_id &&
          m.sender_provider === opt.sender_provider &&
          m.body === opt.body &&
          (m.media_url ?? null) === (opt.media_url ?? null) &&
          Math.abs(new Date(m.created_at).getTime() - optTime) < 15000,
      );
      return !matchedPersisted;
    });
    return [...room.messages, ...filteredOptimistic];
  }, [room.messages, optimisticMessages]);

  useEffect(() => {
    if (mobilePane === 'chat') {
      setSeenMessageCount(displayMessages.length);
    }
    chatEndRef.current?.scrollIntoView({behavior: 'smooth', block: 'nearest'});
  }, [displayMessages.length, mobilePane]);

  useEffect(() => {
    if (!isRequester || !userId || !provider) return;
    let cancelled = false;
    setLoadingLibrary(true);
    void tradezService
      .fetchUserTracks(userId, userId, provider, provider)
      .then((list) => {
        if (cancelled) return;
        const tradeable = list.filter((t) => t.media_type !== 'spotify');
        setMyDemos(tradeable);
        if (tradeable.length > 0) setSelectedLibraryId(tradeable[0].id);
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

  const myLockedIn = isRequester ? room.requester_lock_in : room.owner_lock_in;
  const partnerLockedIn = isRequester ? room.owner_lock_in : room.requester_lock_in;

  const isDirectTradeOwnerNoDemo =
    isPostOwner &&
    !room.target_track_id &&
    !room.targetTrack &&
    !room.target_bounty_id;

  const mySampleDurationSeconds = isPostOwner
    ? isDirectTradeOwnerNoDemo
      ? 0
      : Number(room.owner_sample_duration_seconds ?? room.targetTrack?.duration_seconds ?? 0)
    : Number(room.requester_sample_duration_seconds ?? acceptedOffer?.duration_seconds ?? 0);
  const myVaultReady = isPostOwner ? room.owner_vault_ready : room.requester_vault_ready;
  const partnerVaultReady = isPostOwner ? room.requester_vault_ready : room.owner_vault_ready;
  const myVerifyConfirmed = isPostOwner ? room.owner_verify_confirm : room.requester_verify_confirm;
  const partnerVerifyConfirmed = isPostOwner
    ? room.requester_verify_confirm
    : room.owner_verify_confirm;

  const displayStage: TradeRoomStage =
    viewingStage && viewingStage !== stage && !isCancelled ? viewingStage : stage;
  const isPreviewingPastStage = displayStage !== stage;
  const showRevealed = displayStage === 'revealed';
  const showVerify = displayStage === 'verify';
  const showVault = displayStage === 'vault';
  const showSampling = displayStage === 'sampling' || isCancelled;

  const renderTradeMediaPlayer = ({
    trackId,
    url,
    mediaType,
    title,
    durationSeconds,
  }: {
    trackId: string;
    url: string;
    mediaType: MediaType | string;
    title: string;
    durationSeconds: number | null;
  }) => {
    const parsed = parseExternalEmbedUrl(url);
    const isEmbed =
      (isEmbedMediaType(mediaType) && mediaType !== 'spotify') ||
      (parsed !== null && parsed.provider !== 'spotify');

    if (isEmbed) {
      return (
        <EmbedPlayerCard
          trackId={trackId}
          url={url}
          title={title}
          compact
        />
      );
    }

    if (mediaType === 'video') {
      return (
        <VideoSnippetPlayer
          trackId={trackId}
          videoUrl={url}
          initialDurationSeconds={durationSeconds}
          title={title}
        />
      );
    }

    return (
      <WaveformPlayer
        trackId={trackId}
        audioUrl={url}
        initialDurationSeconds={durationSeconds}
        trackTitle={title}
      />
    );
  };

  const disputeReporterId = room.disputed_by_id ?? room.verify_reported_by ?? null;
  const disputeReporterProvider = room.disputed_by_provider ?? null;
  const disputeReasonText = room.dispute_reason ?? room.verify_report_reason ?? null;
  const isDisputed = Boolean(disputeReporterId && !isCancelled && !isRevealed);
  const iReportedInitial = Boolean(
    userId &&
      disputeReporterId === userId &&
      (!disputeReporterProvider || disputeReporterProvider === provider),
  );
  const iReportedCounter = Boolean(
    userId &&
      room.counter_disputed_by_id === userId &&
      (!room.counter_disputed_by_provider || room.counter_disputed_by_provider === provider),
  );
  const myReportSubmitted = iReportedInitial || iReportedCounter;
  const canSubmitDispute =
    isParticipant &&
    isVerify &&
    !myReportSubmitted &&
    (!isDisputed || !room.counter_disputed_by_id);

  const disputeReporterProfile = disputeReporterId
    ? disputeReporterId === room.owner_id &&
      (!disputeReporterProvider || disputeReporterProvider === room.owner_provider)
      ? room.ownerProfile
      : room.requesterProfile
    : null;
  const counterReporterProfile = room.counter_disputed_by_id
    ? room.counter_disputed_by_id === room.owner_id &&
      (!room.counter_disputed_by_provider ||
        room.counter_disputed_by_provider === room.owner_provider)
      ? room.ownerProfile
      : room.requesterProfile
    : null;

  const unreadMobileChat = Math.max(0, displayMessages.length - seenMessageCount);
  const isTargetUndetermined =
    Boolean(room.targetTrack) &&
    (room.targetTrack?.genre ?? UNDETERMINED_GENRE) === UNDETERMINED_GENRE;

  const targetDisplayTitle =
    room.targetTrack?.title ??
    room.targetBounty?.offering_title ??
    room.targetBounty?.offering_summary ??
    room.targetBounty?.looking_for ??
    'Direct Trade';
  const targetPreviewUrl =
    room.targetTrack?.audio_url ??
    room.targetBounty?.offering_media_url ??
    room.targetBounty?.looking_for_media_url ??
    '';
  const targetPreviewMediaType: MediaType =
    room.targetTrack?.media_type ??
    room.targetBounty?.offering_media_type ??
    room.targetBounty?.looking_for_media_type ??
    'audio';
  const targetGenre = room.targetTrack?.genre ?? room.targetBounty?.genre ?? null;

  const ownerFullUrl = room.owner_full_track_url || '';
  const ownerFullTitle =
    room.owner_full_title || targetDisplayTitle || 'Owner Full Track';
  const ownerFullMediaType: MediaType =
    room.owner_full_media_type === 'video' ? 'video' : targetPreviewMediaType;

  const requesterFullUrl = room.requester_full_track_url || '';
  const requesterFullTitle =
    room.requester_full_title || acceptedOffer?.title || 'Partner Full Track';
  const requesterFullMediaType: MediaType =
    room.requester_full_media_type === 'video'
      ? 'video'
      : acceptedOffer?.media_type ?? 'audio';
  const isFreeOfferRoom =
    Boolean(room.is_free_gift || room.is_free_offer) ||
    (isRevealed && !requesterFullUrl && Boolean(ownerFullUrl));
  const resolvedOwnerFullDuration =
    room.owner_vault_duration_seconds ??
    room.owner_sample_duration_seconds ??
    room.targetTrack?.duration_seconds ??
    null;
  const resolvedRequesterFullDuration =
    room.requester_vault_duration_seconds ??
    room.requester_sample_duration_seconds ??
    acceptedOffer?.duration_seconds ??
    null;
  const ownerPresenceLive = ownerInRoom || isPostOwner;
  const requesterPresenceLive = requesterInRoom || isRequester;

  const handleShareTrade = async () => {
    const shareUrl = `${window.location.origin}/?trade=${room.id}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedTradeLink(true);
      showSuccess('Trade link copied', 'Share this link to open the trade room.');
      window.setTimeout(() => setCopiedTradeLink(false), 2000);
    } catch {
      showError('Copy failed', 'Could not copy link to clipboard.');
    }
  };

  const handleOpenSuggestTargetGenre = () => {
    if (!room.targetTrack || !userId || !provider) return;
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

  const resetOfferUploadState = () => {
    setUploadFile(null);
    setUploadTitle('');
    setSnippetDuration(null);
    setTrimmedAsset(null);
    setCropAudioFile(null);
    setCropAudioDur(null);
    setCropVideoFile(null);
    setCropVideoDur(null);
    setUploadProgress(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleFileSelect = async (e: ChangeEvent<HTMLInputElement>) => {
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

    try {
      await uploadService.verifyFileReadable(file);
      const localDur = await uploadService.extractDurationSeconds(file, detected);

      setUploadMediaType(detected);
      setTrimmedAsset(null);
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

      // Short demo (<=20s) uploads cleanly for Step 1 sampling
      setCropAudioFile(null);
      setCropVideoFile(null);
      setUploadFile(file);
      setSnippetDuration(localDur);
    } catch (err) {
      showError('Could not read file', err);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSubmitOffer = async (e: FormEvent) => {
    e.preventDefault();
    if (
      !userId ||
      !provider ||
      !isRequester ||
      submittingOffer ||
      !isSampling
    ) {
      return;
    }
    if (isTimedOut && !isOwnerActor) {
      showError('Timed out', 'You are currently muted.');
      return;
    }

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
      } else if (uploadMediaType === 'video' && trimmedAsset) {
        mediaUrl = trimmedAsset.secure_url;
        publicId = trimmedAsset.public_id;
        mediaType = 'video';
        title =
          uploadTitle.trim() ||
          (uploadFile ? buildAutoTitleFromFilename(uploadFile.name) : '') ||
          'Demo Offer';
        durationSeconds = snippetDuration ?? trimmedAsset.duration ?? null;
      } else {
        if (!uploadFile) {
          throw new Error('Choose a short demo (<=20s) or trim one first.');
        }

        setUploadProgress(10);
        const signed = await uploadService.fetchSignedUploadPayload();
        const uploaded = await uploadService.uploadMediaToCloudinary(
          uploadFile,
          signed,
          (pct) => {
            setUploadProgress(pct);
          },
        );

        mediaUrl = uploaded.secure_url;
        publicId = uploaded.public_id;
        mediaType = uploadMediaType;
        title =
          uploadTitle.trim() ||
          buildAutoTitleFromFilename(uploadFile.name) ||
          'Demo Offer';
        durationSeconds =
          snippetDuration ??
          (typeof uploaded.duration === 'number'
            ? Math.round(uploaded.duration * 10) / 10
            : null);
      }

      await tradeService.submitRoomOffer({
        roomId: room.id,
        senderId: userId,
        senderProvider: provider,
        ownerId: room.owner_id,
        ownerProvider: room.owner_provider,
        targetTrackId: room.target_track_id ?? null,
        targetTrackTitle: targetDisplayTitle,
        title,
        mediaUrl,
        cloudinaryPublicId: publicId,
        mediaType,
        durationSeconds,
        isOwnerActor,
      });

      resetOfferUploadState();
      showSuccess(
        'Demo offer submitted',
        'Your demo offer has been sent to the trade room.',
      );
      await refreshRoom();
    } catch (err) {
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
    if (!userId || !provider || !isPostOwner) return;
    if (isTimedOut && !isOwnerActor) {
      showError('Timed out', 'You are currently muted.');
      return;
    }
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
        targetTrackId: room.target_track_id ?? null,
        targetTrackTitle: targetDisplayTitle,
        offerTitle,
        isOwnerActor,
      });
      showSuccess(
        decision === 'accepted' ? 'Demo selected!' : 'Demo rejected',
        decision === 'accepted'
          ? 'Both sides can now click Like Demo to advance to Step 2: Full-Track Vault.'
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
    if (!userId || !provider || !isParticipant || lockBusy || !isSampling) return;
    if (isTimedOut && !isOwnerActor) {
      showError('Timed out', 'You are currently muted.');
      return;
    }
    setLockBusy(true);
    try {
      const updated = await tradeService.toggleRoomLockIn({
        room,
        userId,
        provider,
        lockIn: !myLockedIn,
        isOwnerActor,
      });
      if (updated.stage === 'vault' || (updated.requester_lock_in && updated.owner_lock_in)) {
        showSuccess(
          'Step 1 Approved — Vault Unlocked!',
          'Both sides now upload their full-length track in Step 2.',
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

  const handleVaultFileSelect = async (e: ChangeEvent<HTMLInputElement>) => {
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
    const validation =
      detected === 'video'
        ? uploadService.validateVideoFile(file)
        : uploadService.validateAudioFile(file);
    if (!validation.valid) {
      showError('Invalid file', validation.error);
      if (vaultFileInputRef.current) vaultFileInputRef.current.value = '';
      return;
    }
    try {
      await uploadService.verifyFileReadable(file);
      const localDur = await uploadService.extractDurationSeconds(file, detected);
      if (localDur === null || localDur <= 0) {
        showError('Unreadable duration', 'Could not read the full track duration from this file.');
        if (vaultFileInputRef.current) vaultFileInputRef.current.value = '';
        return;
      }
      if (mySampleDurationSeconds > 0 && localDur <= mySampleDurationSeconds) {
        showError(
          'Full track too short',
          `Your full track (${formatAudioTime(localDur)}) must be strictly longer than your Step 1 demo (${formatAudioTime(mySampleDurationSeconds)}).`,
        );
        if (vaultFileInputRef.current) vaultFileInputRef.current.value = '';
        return;
      }
      setVaultFile(file);
      setVaultMediaType(detected);
      setVaultDuration(localDur);
      if (!vaultTitle.trim()) {
        setVaultTitle(
          buildAutoTitleFromFilename(file.name) ||
            (isPostOwner ? ownerFullTitle : requesterFullTitle),
        );
      }
    } catch (err) {
      showError('Could not read file', err);
      if (vaultFileInputRef.current) vaultFileInputRef.current.value = '';
    }
  };

  const handleUploadVaultTrack = async (e: FormEvent) => {
    e.preventDefault();
    if (!userId || !provider || !isParticipant || !isVault || vaultUploading) return;
    if (!vaultFile || vaultDuration === null) {
      showError('Select full track', 'Choose your full-length track file first.');
      return;
    }
    if (mySampleDurationSeconds > 0 && vaultDuration <= mySampleDurationSeconds) {
      showError(
        'Full track too short',
        `Your full track (${formatAudioTime(vaultDuration)}) must be strictly longer than your Step 1 demo (${formatAudioTime(mySampleDurationSeconds)}).`,
      );
      return;
    }

    setVaultUploading(true);
    setVaultUploadPct(8);
    try {
      const updated = await tradeService.uploadRoomVaultTrack({
        room,
        userId,
        provider,
        file: vaultFile,
        mediaType: vaultMediaType,
        title: vaultTitle.trim() || (isPostOwner ? ownerFullTitle : requesterFullTitle),
        durationSeconds: vaultDuration,
        onProgress: (pct) => {
          setVaultUploadPct(pct);
        },
      });
      setVaultFile(null);
      setVaultDuration(null);
      setVaultUploadPct(null);
      if (vaultFileInputRef.current) vaultFileInputRef.current.value = '';
      showSuccess(
        updated.stage === 'verify'
          ? 'Both full tracks sealed! Step 3: Verify Vault ready.'
          : 'Full track sealed in Vault!',
        updated.stage === 'verify'
          ? 'Listen to the 3x 5s preview slices to confirm before downloads unlock.'
          : 'Waiting for your trade partner to upload their full track.',
      );
      await refreshRoom();
    } catch (err) {
      showError('Vault upload failed', err);
    } finally {
      setVaultUploading(false);
      setVaultUploadPct(null);
    }
  };

  const handleFreeOfferFileSelect = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const detected = detectMediaType(file);
    if (!detected) {
      showError('Unsupported format', 'Pick an audio or video file.');
      if (freeOfferInputRef.current) freeOfferInputRef.current.value = '';
      return;
    }
    const validation =
      detected === 'video'
        ? uploadService.validateVideoFile(file)
        : uploadService.validateAudioFile(file);
    if (!validation.valid) {
      showError('Invalid file', validation.error);
      if (freeOfferInputRef.current) freeOfferInputRef.current.value = '';
      return;
    }
    try {
      await uploadService.verifyFileReadable(file);
      const localDur = await uploadService.extractDurationSeconds(file, detected);
      setFreeOfferFile(file);
      setFreeOfferMediaType(detected);
      setFreeOfferDuration(localDur);
      if (!freeOfferTitle.trim()) {
        setFreeOfferTitle(buildAutoTitleFromFilename(file.name) || ownerFullTitle);
      }
    } catch (err) {
      showError('Could not read file', err);
      if (freeOfferInputRef.current) freeOfferInputRef.current.value = '';
    }
  };

  const handleConfirmFreeOffer = async (e: FormEvent) => {
    e.preventDefault();
    if (!userId || !provider || !isPostOwner || freeOfferBusy) return;
    if (!freeOfferFile) {
      showError('Select full track', 'Upload your full track file first.');
      return;
    }
    setFreeOfferBusy(true);
    setFreeOfferPct(8);
    try {
      await tradeService.offerTradeForFree({
        room,
        ownerId: userId,
        ownerProvider: provider,
        file: freeOfferFile,
        mediaType: freeOfferMediaType,
        title: freeOfferTitle.trim() || ownerFullTitle,
        durationSeconds: freeOfferDuration ?? 0,
        onProgress: (pct) => setFreeOfferPct(pct),
        isOwnerActor,
      });
      setFreeOfferOpen(false);
      setFreeOfferFile(null);
      setFreeOfferDuration(null);
      setFreeOfferPct(null);
      showSuccess('Offered for free!', 'Your full track is now unlocked for your partner.');
      await refreshRoom();
    } catch (err) {
      showError('Could not offer for free', err);
    } finally {
      setFreeOfferBusy(false);
      setFreeOfferPct(null);
    }
  };

  const handleToggleVerifyConfirm = async () => {
    if (!userId || !provider || !isParticipant || !isVerify || verifyBusy) return;
    setVerifyBusy(true);
    try {
      const updated = await tradeService.confirmVerifyVaultTrack({
        room,
        userId,
        provider,
        confirm: !myVerifyConfirmed,
        isOwnerActor,
      });
      if (updated.stage === 'revealed' || updated.status === 'completed') {
        showSuccess(
          'TRADE VERIFIED — FULL TRACKS UNLOCKED!',
          'Both creators confirmed. Download buttons are live below.',
        );
      } else {
        showSuccess(
          !myVerifyConfirmed
            ? 'Confirmed Real Track (1/2)'
            : 'Verification confirmation removed',
          !myVerifyConfirmed ? 'Waiting for partner to confirm.' : undefined,
        );
      }
      await refreshRoom();
    } catch (err) {
      showError('Could not confirm verification', err);
    } finally {
      setVerifyBusy(false);
    }
  };

  const handleReportFakeVerify = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!userId || !provider || !isParticipant || !isVerify || reportBusy) return;
    setReportBusy(true);
    try {
      await tradeService.reportFakeVerifyVaultTrack({
        room,
        userId,
        provider,
        reason: reportReason,
        isOwnerActor,
      });
      setReportOpen(false);
      setReportReason('');
      showSuccess(
        isDisputed ? 'Counter-dispute submitted!' : 'Fake track dispute opened!',
        'Verify Vault is paused while the Owner reviews. Partner & Owner were alerted.',
      );
      await refreshRoom();
    } catch (err) {
      showError('Could not submit dispute', err);
    } finally {
      setReportBusy(false);
    }
  };

  const handleEndTradeNow = async () => {
    if (!userId || !provider || !isParticipant || endBusy || isRevealed || isCancelled) {
      return;
    }
    setEndBusy(true);
    try {
      await tradeService.endTradeNow({
        room,
        userId,
        provider,
      });
      showSuccess(
        'Trade ended',
        'Sealed files were never revealed.',
      );
      await refreshRoom();
      setConfirmEndTrade(false);
    } catch (err) {
      showError('Could not end trade', err);
    } finally {
      setEndBusy(false);
    }
  };

  const handleNudgeAnotherDemo = async () => {
    if (!userId || !provider || !isPostOwner || !isSampling || nudging) return;
    if (isTimedOut && !isOwnerActor) {
      showError('Timed out', 'You are currently muted.');
      return;
    }
    setNudging(true);
    try {
      await tradeService.nudgeAnotherDemo({
        room,
        senderId: userId,
        senderProvider: provider,
        isOwnerActor,
      });
      showSuccess('Nudge sent', 'Asked your trade partner to drop another demo.');
      await refreshRoom();
    } catch (err) {
      showError('Could not send nudge', err);
    } finally {
      setNudging(false);
    }
  };

  const sendMessageText = async (
    rawBody: string,
    media?: {url: string; type: KlipyMediaType} | null,
  ) => {
    const clean = rawBody.trim();
    if (
      !userId ||
      !provider ||
      !isParticipant ||
      sendingChat ||
      (!clean && !media?.url) ||
      isCancelled
    ) {
      return;
    }
    if (isTimedOut && !isOwnerActor) {
      showError('Timed out', 'You are currently muted.');
      return;
    }

    const tempId = `opt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const senderProfile: ProfileSummary | null = isPostOwner
      ? room.ownerProfile
      : room.requesterProfile;
    const optimisticMsg: TradeRoomMessageRecord = {
      id: tempId,
      room_id: room.id,
      sender_id: userId,
      sender_provider: provider,
      body: clean,
      media_url: media?.url ?? null,
      media_type: media?.type ?? null,
      created_at: new Date().toISOString(),
      senderProfile,
    };

    const previousMedia = attachedMedia;
    setSendingChat(true);
    setShowKlipyPicker(false);
    setChatText('');
    setAttachedMedia(null);
    setOptimisticMessages((prev) => [...prev, optimisticMsg]);

    if (broadcastChannelRef.current) {
      try {
        void broadcastChannelRef.current.send({
          type: 'broadcast',
          event: 'chat_message',
          payload: optimisticMsg,
        });
      } catch {
        // Non-fatal
      }
    }

    try {
      const persisted = await tradeService.sendRoomMessage({
        roomId: room.id,
        senderId: userId,
        senderProvider: provider,
        body: clean,
        mediaUrl: media?.url ?? null,
        mediaType: media?.type ?? null,
      });
      klipyAnalytics.trackEngagement('trade_chat', {
        roomId: room.id,
        hasMedia: Boolean(media?.url),
      });
      setOptimisticMessages((prev) =>
        prev.map((m) => (m.id === tempId ? {...m, id: persisted.id} : m)),
      );
      await refreshRoom();
    } catch (err) {
      setOptimisticMessages((prev) => prev.filter((m) => m.id !== tempId));
      setChatText(clean);
      setAttachedMedia(previousMedia);
      showError('Could not send message', err);
    } finally {
      setSendingChat(false);
    }
  };

  const handleSendChat = async (e: FormEvent) => {
    e.preventDefault();
    await sendMessageText(
      chatText,
      attachedMedia ? {url: attachedMedia.url, type: attachedMedia.type} : null,
    );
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
      aria-label="Live Trade Room"
      className="flex flex-col gap-3 lg:h-[calc(100dvh-6rem)] lg:overflow-hidden"
    >
      {/* Flattened Calm Studio Header + Animated 4-Step Progress Stepper */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-zinc-200/80 pb-3 dark:border-white/[0.07]">
        <div className="flex min-w-0 items-center gap-2.5">
          <motion.button
            type="button"
            whileTap={{scale: 0.95}}
            onClick={onBack}
            className="flex min-h-[34px] items-center gap-1.5 rounded-xl bg-zinc-100 px-3 text-xs font-bold text-zinc-700 transition-colors hover:bg-zinc-200/70 dark:bg-white/[0.05] dark:text-zinc-200 dark:hover:bg-white/[0.09]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back</span>
          </motion.button>

          <div className="min-w-0">
            {editingRoomName && isParticipant ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (savingRoomName) return;
                  setSavingRoomName(true);
                  void tradeService
                    .updateRoomName({roomId: room.id, roomName: roomNameDraft})
                    .then((saved) => {
                      const updated = {...room, room_name: saved};
                      setRoom(updated);
                      onRoomUpdated(updated);
                      setEditingRoomName(false);
                      showSuccess(saved ? 'Room renamed' : 'Room name cleared');
                    })
                    .catch((err) => showError('Could not rename room', err))
                    .finally(() => setSavingRoomName(false));
                }}
                className="flex items-center gap-1.5"
              >
                <input
                  type="text"
                  maxLength={80}
                  autoFocus
                  value={roomNameDraft}
                  onChange={(e) => setRoomNameDraft(e.target.value)}
                  placeholder={`${getDisplayName(room.ownerProfile)} ↔ ${getDisplayName(room.requesterProfile)}`}
                  className="h-8 w-44 rounded-lg border border-zinc-300 bg-white px-2.5 text-xs font-bold text-zinc-900 focus:border-[var(--aftloz-accent)] focus:outline-none sm:w-56 dark:border-white/[0.12] dark:bg-[var(--aftloz-surface)] dark:text-white"
                />
                <button
                  type="submit"
                  disabled={savingRoomName}
                  aria-label="Save room name"
                  className="aftloz-accent-bg flex h-8 w-8 items-center justify-center rounded-lg"
                >
                  {savingRoomName ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Check className="h-3.5 w-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingRoomName(false);
                    setRoomNameDraft(room.room_name ?? '');
                  }}
                  aria-label="Cancel rename"
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 text-zinc-500 hover:bg-zinc-100 dark:border-white/[0.08] dark:text-zinc-400"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </form>
            ) : (
              <div className="flex items-center gap-1.5">
                <h2 className="truncate font-display text-sm font-extrabold tracking-tight text-zinc-900 sm:text-base dark:text-white">
                  {room.room_name?.trim() ? (
                    room.room_name
                  ) : (
                    <>
                      {getDisplayName(room.ownerProfile)}{' '}
                      <span className="font-normal text-zinc-400">↔</span>{' '}
                      {getDisplayName(room.requesterProfile)}
                    </>
                  )}
                </h2>
                {isParticipant && !isCancelled ? (
                  <button
                    type="button"
                    onClick={() => {
                      setRoomNameDraft(room.room_name ?? '');
                      setEditingRoomName(true);
                    }}
                    title="Rename trade room"
                    aria-label="Rename trade room"
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-white/[0.06] dark:hover:text-zinc-200"
                  >
                    <Pencil className="h-3 w-3" />
                  </button>
                ) : null}
                {!isParticipant ? (
                  <span className="inline-flex items-center gap-1 rounded-md bg-zinc-100 px-1.5 py-0.5 text-[10px] font-bold text-zinc-600 dark:bg-white/[0.06] dark:text-zinc-300">
                    <Eye className="h-2.5 w-2.5" />
                    <span>View</span>
                  </span>
                ) : null}
              </div>
            )}
          </div>
        </div>

        {/* Crisp Clickable 4-Step Progress Stepper */}
        <ol
          aria-label="Trade progress"
          className="flex items-center gap-1 rounded-xl bg-zinc-100/80 p-1 sm:gap-1.5 dark:bg-white/[0.03]"
        >
          {(
            [
              {
                num: '1',
                stageKey: 'sampling' as TradeRoomStage,
                label: 'Sample',
                active: displayStage === 'sampling',
                done: isVault || isVerify || isRevealed,
                currentOrder: isSampling ? 0 : isVault ? 1 : isVerify ? 2 : isRevealed ? 3 : -1,
                stepOrder: 0,
              },
              {
                num: '2',
                stageKey: 'vault' as TradeRoomStage,
                label: 'Vault',
                active: displayStage === 'vault',
                done: isVerify || isRevealed,
                currentOrder: isSampling ? 0 : isVault ? 1 : isVerify ? 2 : isRevealed ? 3 : -1,
                stepOrder: 1,
              },
              {
                num: '3',
                stageKey: 'verify' as TradeRoomStage,
                label: 'Verify',
                active: displayStage === 'verify',
                done: isRevealed,
                currentOrder: isSampling ? 0 : isVault ? 1 : isVerify ? 2 : isRevealed ? 3 : -1,
                stepOrder: 2,
              },
              {
                num: '4',
                stageKey: 'revealed' as TradeRoomStage,
                label: 'Unlocked',
                active: displayStage === 'revealed',
                done: isRevealed,
                currentOrder: isSampling ? 0 : isVault ? 1 : isVerify ? 2 : isRevealed ? 3 : -1,
                stepOrder: 3,
              },
            ] as const
          ).map((step) => {
            const canPreview = !isCancelled && step.stepOrder <= step.currentOrder;
            return (
              <li key={step.num} className="relative">
                <button
                  type="button"
                  disabled={!canPreview}
                  onClick={() => {
                    if (!canPreview) return;
                    setViewingStage(step.stageKey === stage ? null : step.stageKey);
                  }}
                  title={
                    canPreview
                      ? step.stageKey === stage
                        ? `Current step: ${step.label}`
                        : `Preview completed step: ${step.label}`
                      : `Locked until previous step completes`
                  }
                  className={`relative flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors disabled:cursor-default ${
                    step.done && !step.active
                      ? 'text-[#5F7C6A] hover:bg-black/5 dark:text-[#A9C2B2] dark:hover:bg-white/[0.06]'
                      : step.active
                        ? 'text-zinc-900 dark:text-white'
                        : 'text-zinc-400 dark:text-zinc-500'
                  }`}
                >
                  {step.active ? (
                    <motion.span
                      layoutId={`trade-step-pill-${room.id}`}
                      transition={{type: 'spring', stiffness: 420, damping: 32}}
                      className={`pointer-events-none absolute inset-0 rounded-lg border ${
                        displayStage === 'revealed'
                          ? 'border-[#8BA695]/40 bg-[#8BA695]/15'
                          : 'border-white/[0.1] bg-white shadow-sm dark:bg-[#18181D]'
                      }`}
                    />
                  ) : null}
                  <span
                    className={`relative z-10 flex h-4 w-4 shrink-0 items-center justify-center rounded-full font-mono text-[9px] font-extrabold ${
                      step.done
                        ? 'bg-[#8BA695] text-white'
                        : step.active
                          ? 'aftloz-accent-bg'
                          : 'bg-zinc-200/90 text-zinc-500 dark:bg-white/[0.08] dark:text-zinc-400'
                    }`}
                  >
                    {step.done ? <Check className="h-2.5 w-2.5" /> : step.num}
                  </span>
                  <span className="relative z-10 hidden sm:inline">{step.label}</span>
                </button>
              </li>
            );
          })}
        </ol>

        <motion.button
          type="button"
          whileTap={{scale: 0.95}}
          onClick={() => void handleShareTrade()}
          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl bg-zinc-100 px-3 text-[11px] font-bold text-zinc-700 transition-colors hover:bg-zinc-200/70 dark:bg-white/[0.05] dark:text-zinc-200 dark:hover:bg-white/[0.09]"
        >
          {copiedTradeLink ? (
            <Check className="h-3.5 w-3.5 text-[#8BA695]" />
          ) : (
            <Share2 className="h-3.5 w-3.5" />
          )}
          <span className="hidden sm:inline">
            {copiedTradeLink ? 'Copied' : 'Share'}
          </span>
        </motion.button>
      </div>

      {/* Prominent Top Action Bar (0 / 2 Approved · Like Demo · End Trade) right under progress pills */}
      {isSampling && isParticipant ? (
        <div
          className={`flex shrink-0 flex-wrap items-center justify-between gap-2.5 rounded-2xl border bg-white px-4 py-2 transition-colors dark:bg-[var(--aftloz-surface)] ${
            Boolean(room.accepted_offer_id) &&
            room.requester_lock_in !== room.owner_lock_in
              ? 'border-[var(--aftloz-accent-border)]'
              : 'border-zinc-200/80 dark:border-white/[0.08]'
          }`}
        >
          <div className="flex items-center gap-2 text-xs font-bold text-zinc-700 dark:text-zinc-300">
            <ShieldCheck className="aftloz-accent-text h-4 w-4 shrink-0" />
            <span
              className={
                Boolean(room.accepted_offer_id) &&
                room.requester_lock_in !== room.owner_lock_in
                  ? 'font-extrabold text-[#7A613E] dark:text-[#DFCFAF]'
                  : ''
              }
            >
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

          <div className="flex flex-wrap items-center gap-2">
            {isPostOwner ? (
              <button
                type="button"
                onClick={() => setFreeOfferOpen(true)}
                disabled={endBusy || lockBusy}
                className="flex min-h-[34px] items-center justify-center gap-1.5 rounded-xl border border-zinc-200/80 bg-zinc-50 px-3 text-xs font-semibold text-zinc-700 transition-colors hover:border-[var(--aftloz-accent-border)] hover:text-zinc-900 disabled:opacity-50 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-200 dark:hover:text-white"
              >
                <Gift className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Offer for Free</span>
              </button>
            ) : null}

            <button
              type="button"
              disabled={
                lockBusy ||
                (isTimedOut && !isOwnerActor) ||
                (!myLockedIn && !room.accepted_offer_id)
              }
              onClick={() => void handleToggleLockIn()}
              className={`flex min-h-[34px] items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-extrabold transition-all disabled:cursor-not-allowed disabled:border disabled:border-zinc-200 disabled:bg-zinc-100 disabled:text-zinc-400 disabled:shadow-none dark:disabled:border-white/[0.06] dark:disabled:bg-white/[0.04] dark:disabled:text-zinc-500 ${
                myLockedIn
                  ? 'border border-[#34C782]/50 bg-[#34C782]/15 text-[#1F7A50] dark:text-[#7CE0B0]'
                  : 'bg-[#2E8B5F] text-white shadow-sm hover:bg-[#34C782] hover:text-[#09090B] dark:bg-[#34C782] dark:text-[#09090B] dark:hover:brightness-105'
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
              disabled={endBusy}
              onClick={() => setConfirmEndTrade(true)}
              className="flex min-h-[34px] items-center justify-center gap-1.5 rounded-xl border border-zinc-200/80 bg-zinc-50 px-3 text-xs font-bold text-zinc-600 transition-colors hover:border-red-500/50 hover:text-red-400 disabled:opacity-50 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)] dark:text-zinc-300"
            >
              {endBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <XCircle className="h-3.5 w-3.5" />
              )}
              <span>End Trade</span>
            </button>
          </div>
        </div>
      ) : null}

      {/* Prominent Members-Sidebar-Style Live Presence Bar for BOTH Participants */}
      <div className="flex shrink-0 flex-wrap items-center gap-x-6 gap-y-2 px-1">
        {[
          {
            label: 'Owner',
            profile: room.ownerProfile,
            online: ownerPresenceLive,
            isYou: isPostOwner,
          },
          {
            label: 'Partner',
            profile: room.requesterProfile,
            online: requesterPresenceLive,
            isYou: isRequester,
          },
        ].map((member) => (
          <button
            key={member.label}
            type="button"
            onClick={() =>
              member.profile?.username && onNavigateToProfile(member.profile.username)
            }
            className="group flex min-w-0 items-center gap-2.5 text-left"
          >
            <div className="relative shrink-0">
              <UserAvatar
                username={member.profile?.username}
                avatarUrl={member.profile?.avatar_url}
                isOwner={member.profile?.is_owner === true}
                size="sm"
              />
              <span
                aria-hidden="true"
                className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-white dark:border-[#09090B] ${
                  member.online ? 'bg-[#8BA695]' : 'bg-zinc-400 dark:bg-zinc-600'
                }`}
              />
            </div>
            <div className="min-w-0 leading-tight">
              <p className="truncate text-xs font-bold text-zinc-900 group-hover:underline dark:text-white">
                {getDisplayName(member.profile)}
                {member.isYou ? (
                  <span className="ml-1 font-normal text-zinc-400">(you)</span>
                ) : null}
              </p>
              <p
                className={`flex items-center gap-1.5 text-[11px] font-semibold ${
                  member.online
                    ? 'text-[#5F7C6A] dark:text-[#A9C2B2]'
                    : 'text-zinc-500 dark:text-zinc-500'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`h-1.5 w-1.5 rounded-full ${
                    member.online
                      ? 'animate-pulse bg-[#8BA695]'
                      : 'bg-zinc-400 dark:bg-zinc-600'
                  }`}
                />
                <span>{member.online ? 'In room' : 'Away'}</span>
                <span className="font-normal text-zinc-400 dark:text-zinc-600">
                  · {member.label}
                </span>
              </p>
            </div>
          </button>
        ))}
        {!partnerInRoom && isParticipant && !isCancelled && !isRevealed ? (
          <span className="ml-auto hidden text-[11px] text-zinc-400 md:inline">
            Partner gets notified when you update the room
          </span>
        ) : null}
      </div>

      {/* Mobile Instant Toggle: Trade Room vs Chat */}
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
          <ArrowLeftRight className="aftloz-accent-text h-3.5 w-3.5" />
          <span>Trade Room</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setMobilePane('chat');
            setSeenMessageCount(displayMessages.length);
          }}
          className={`flex min-h-[38px] items-center justify-center gap-2 rounded-lg text-xs font-bold transition-colors ${
            mobilePane === 'chat'
              ? 'bg-white text-zinc-900 shadow-sm dark:bg-[var(--aftloz-surface)] dark:text-white'
              : 'text-zinc-500 dark:text-zinc-400'
          }`}
        >
          <MessageCircle className="h-3.5 w-3.5 text-[#DFCFAF]" />
          <span>
            Trade Chat{displayMessages.length > 0 ? ` (${displayMessages.length})` : ''}
          </span>
          {unreadMobileChat > 0 && mobilePane !== 'chat' ? (
            <span className="h-2 w-2 rounded-full bg-red-500" />
          ) : null}
        </button>
      </div>

      {/* Single-Screen Split Room: Left (~62%) Trade Cards | Right (~38%) Docked Trade Chat */}
      <div className="grid min-h-0 flex-1 gap-3.5 lg:grid-cols-[minmax(0,1.62fr)_minmax(300px,1fr)]">
        {/* LEFT (~62%): Trade Cards + Vault + Reveal */}
        <div
          className={`min-h-0 flex-col gap-3 ${
            mobilePane === 'chat' ? 'hidden lg:flex' : 'flex'
          }`}
        >
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-0.5">
            <AnimatePresence mode="wait">
              {stageTransitionLabel ? (
                <motion.div
                  key="stage-loading"
                  initial={{opacity: 0, scale: 0.98}}
                  animate={{opacity: 1, scale: 1}}
                  exit={{opacity: 0, scale: 0.98}}
                  transition={{duration: 0.18}}
                  className="flex min-h-[240px] flex-col items-center justify-center gap-3 rounded-2xl border border-zinc-200/80 bg-white/80 p-8 text-center dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]"
                >
                  <Loader2
                    className="h-6 w-6 animate-spin"
                    style={{color: activeThemeMeta.accentHex}}
                  />
                  <p className="font-display text-sm font-bold text-zinc-900 dark:text-white">
                    {stageTransitionLabel}
                  </p>
                  <div className="h-1 w-32 overflow-hidden rounded-full bg-zinc-200 dark:bg-white/[0.08]">
                    <motion.div
                      initial={{x: '-100%'}}
                      animate={{x: '100%'}}
                      transition={{duration: 0.55, ease: 'easeInOut'}}
                      className="aftloz-accent-bg h-full w-full"
                    />
                  </div>
                </motion.div>
              ) : (
                <motion.div
                  key={stage}
                  initial={{opacity: 0, y: 10}}
                  animate={{opacity: 1, y: 0}}
                  exit={{opacity: 0, y: -6}}
                  transition={{duration: 0.22, ease: [0.22, 1, 0.36, 1]}}
                  className="space-y-3"
                >
            {isPreviewingPastStage ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#C9B086]/45 bg-[#C9B086]/12 px-3.5 py-2 text-xs">
                <span className="font-bold text-[#7A613E] dark:text-[#DFCFAF]">
                  Viewing Completed Step ({displayStage === 'sampling' ? '1 · Sample' : displayStage === 'vault' ? '2 · Vault' : '3 · Verify'})
                </span>
                <button
                  type="button"
                  onClick={() => setViewingStage(null)}
                  className="aftloz-accent-bg rounded-lg px-2.5 py-1 text-[11px] font-extrabold hover:brightness-110"
                >
                  Back to Current Step
                </button>
              </div>
            ) : null}

            {!isDisputed &&
            !isCancelled &&
            (Boolean(room.dispute_cleared_at) ||
              room.messages.some((m) =>
                m.body?.includes('Reviewed by Aftloz Admin — Trade cleared & resumed.'),
              )) ? (
              <div
                role="status"
                className="flex items-center gap-2 rounded-xl border border-[#8BA695]/45 bg-[#8BA695]/14 px-3.5 py-2.5 text-xs font-bold text-[#5F7C6A] dark:text-[#A9C2B2]"
              >
                <ShieldCheck className="h-4 w-4 shrink-0" />
                <span>Reviewed by Aftloz Admin — Trade cleared &amp; resumed.</span>
              </div>
            ) : null}

            {isCancelled ? (
              <div className="rounded-2xl border border-red-500/40 bg-red-500/10 p-4 text-center">
                <p className="font-display text-sm font-extrabold text-red-400">
                  Trade Ended
                </p>
                <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-300">
                  Sealed files were never revealed.
                </p>
              </div>
            ) : null}

            {/* Stage 4: Full Tracks Unlocked + Downloads */}
            {showRevealed ? (
              <div className="space-y-3">
                <div
                  className={`${
                    justUnlocked ? 'aftloz-unlock-pop ' : ''
                  }flex items-center justify-between gap-3 rounded-2xl border border-[#8BA695]/35 bg-[#8BA695]/10 px-4 py-3`}
                >
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#8BA695]/20 text-[#8BA695] dark:text-[#A9C2B2]">
                      <Handshake className="h-4 w-4" />
                    </div>
                    <div>
                      <h3 className="font-display text-sm font-extrabold text-zinc-900 dark:text-white">
                        {isFreeOfferRoom ? 'Track Offered for Free' : 'Full-Track Vault Unlocked'}
                      </h3>
                      <p className="text-[11px] text-zinc-600 dark:text-zinc-300">
                        {isFreeOfferRoom
                          ? 'The Demo Owner shared the full track with no trade required.'
                          : 'Stream or download both verified full tracks below.'}
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#8BA695]/20 px-2.5 py-1 text-[11px] font-extrabold text-[#5F7C6A] dark:text-[#A9C2B2]">
                    <Unlock className="h-3 w-3" />
                    <span>Complete</span>
                  </span>
                </div>

                <div className={`grid gap-3 ${isFreeOfferRoom && !requesterFullUrl ? 'md:grid-cols-1 max-w-lg' : 'md:grid-cols-2'}`}>
                  {/* Post Owner Full Track */}
                  <div className="rounded-2xl border border-[#8BA695]/35 bg-white p-4 dark:bg-[var(--aftloz-surface)]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-md border border-[#C9B086]/45 bg-[#C9B086]/12 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#7A613E] dark:text-[#DFCFAF]">
                        Owner Full Track
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-md bg-[#8BA695]/15 px-2 py-0.5 text-[10px] font-bold text-[#5F7C6A] dark:text-[#A9C2B2]">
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
                        renderTradeMediaPlayer({
                          trackId: `reveal-owner-${room.id}`,
                          url: ownerFullUrl,
                          mediaType: ownerFullMediaType,
                          title: ownerFullTitle,
                          durationSeconds: resolvedOwnerFullDuration,
                        })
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

                  {/* Partner Full Track (hidden on pure free-offer rooms with no partner track) */}
                  {!isFreeOfferRoom || requesterFullUrl ? (
                  <div className="rounded-2xl border border-[#8BA695]/35 bg-white p-4 dark:bg-[var(--aftloz-surface)]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="aftloz-accent-soft rounded-md border px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider">
                        Partner Full Track
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-md bg-[#8BA695]/15 px-2 py-0.5 text-[10px] font-bold text-[#5F7C6A] dark:text-[#A9C2B2]">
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
                        renderTradeMediaPlayer({
                          trackId: `reveal-req-${room.id}`,
                          url: requesterFullUrl,
                          mediaType: requesterFullMediaType,
                          title: requesterFullTitle,
                          durationSeconds: resolvedRequesterFullDuration,
                        })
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
                        className="mt-3 flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl bg-[#8BA695] px-4 text-xs font-extrabold text-white hover:brightness-110 disabled:opacity-50"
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
                  ) : null}
                </div>
              </div>
            ) : null}

            {/* Step 2: Symmetric Full-Track Vault Upload (strictly longer than Step 1 demo) */}
            {showVault ? (
              <div className="space-y-3">
                <div className="rounded-2xl border border-zinc-200/80 bg-white p-4 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="aftloz-accent-soft flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border">
                        <Lock className="h-4 w-4" />
                      </div>
                      <div>
                        <h3 className="font-display text-sm font-extrabold text-zinc-900 dark:text-white">
                          Step 2 · Full-Track Vault
                        </h3>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          Both creators must upload their full track strictly longer than their Step 1 demo.
                        </p>
                      </div>
                    </div>

                    <span className="rounded-lg bg-[#C9B086]/15 px-2.5 py-1 font-mono text-[11px] font-extrabold text-[#7A613E] dark:text-[#DFCFAF]">
                      {(room.owner_vault_ready ? 1 : 0) + (room.requester_vault_ready ? 1 : 0)} / 2 Ready
                    </span>
                  </div>

                  <div className="mt-3.5 grid gap-3 sm:grid-cols-2">
                    {/* Demo Owner Vault Slot */}
                    <div className="rounded-xl border border-zinc-200/80 bg-zinc-50 p-3 dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#7A613E] dark:text-[#DFCFAF]">
                          Owner Track
                        </span>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                            room.owner_vault_ready
                              ? 'bg-[#8BA695]/15 text-[#5F7C6A] dark:text-[#A9C2B2]'
                              : 'bg-zinc-200/80 text-zinc-600 dark:bg-white/[0.07] dark:text-zinc-400'
                          }`}
                        >
                          {room.owner_vault_ready ? 'Sealed ✓' : 'Waiting Upload'}
                        </span>
                      </div>
                      <p className="mt-1.5 truncate text-xs font-bold text-zinc-900 dark:text-white">
                        {getDisplayName(room.ownerProfile)} · {ownerFullTitle}
                      </p>
                      {room.owner_vault_duration_seconds ? (
                        <p className="mt-0.5 font-mono text-[10px] text-[#5F7C6A] dark:text-[#A9C2B2]">
                          Full length: {formatAudioTime(room.owner_vault_duration_seconds)}
                        </p>
                      ) : room.owner_sample_duration_seconds ? (
                        <p className="mt-0.5 font-mono text-[10px] text-zinc-500">
                          Must be &gt; {formatAudioTime(room.owner_sample_duration_seconds)} Step 1 demo
                        </p>
                      ) : null}
                    </div>

                    {/* Trade Partner Vault Slot */}
                    <div className="rounded-xl border border-zinc-200/80 bg-zinc-50 p-3 dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="aftloz-accent-text text-[11px] font-extrabold uppercase tracking-wider">
                          Partner Track
                        </span>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                            room.requester_vault_ready
                              ? 'bg-[#8BA695]/15 text-[#5F7C6A] dark:text-[#A9C2B2]'
                              : 'bg-zinc-200/80 text-zinc-600 dark:bg-white/[0.07] dark:text-zinc-400'
                          }`}
                        >
                          {room.requester_vault_ready ? 'Sealed ✓' : 'Waiting Upload'}
                        </span>
                      </div>
                      <p className="mt-1.5 truncate text-xs font-bold text-zinc-900 dark:text-white">
                        {getDisplayName(room.requesterProfile)} · {requesterFullTitle}
                      </p>
                      {room.requester_vault_duration_seconds ? (
                        <p className="mt-0.5 font-mono text-[10px] text-[#5F7C6A] dark:text-[#A9C2B2]">
                          Full length: {formatAudioTime(room.requester_vault_duration_seconds)}
                        </p>
                      ) : room.requester_sample_duration_seconds ? (
                        <p className="mt-0.5 font-mono text-[10px] text-zinc-500">
                          Must be &gt; {formatAudioTime(room.requester_sample_duration_seconds)} Step 1 demo
                        </p>
                      ) : null}
                    </div>
                  </div>

                  {isParticipant && !isPreviewingPastStage ? (
                    myVaultReady ? (
                      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#8BA695]/35 bg-[#8BA695]/10 px-3.5 py-2.5">
                        <div className="flex items-center gap-2 text-xs font-bold text-[#5F7C6A] dark:text-[#A9C2B2]">
                          <CheckCircle2 className="h-4 w-4 shrink-0" />
                          <span>
                            Your full track is sealed in the Vault.{' '}
                            {partnerVaultReady
                              ? 'Advancing to Step 3: Verify Vault...'
                              : 'Waiting for your partner to upload theirs.'}
                          </span>
                        </div>
                        <button
                          type="button"
                          disabled={endBusy}
                          onClick={() => setConfirmEndTrade(true)}
                          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-bold text-zinc-600 hover:border-red-500/50 hover:text-red-400 dark:border-white/[0.08] dark:bg-[#0B0A0E] dark:text-zinc-300"
                        >
                          {endBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <XCircle className="h-3.5 w-3.5" />}
                          <span>End Trade</span>
                        </button>
                      </div>
                    ) : (
                      <form
                        onSubmit={handleUploadVaultTrack}
                        className="mt-3.5 space-y-2.5 rounded-xl border border-zinc-200/80 bg-zinc-50 p-3.5 dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs font-extrabold text-zinc-900 dark:text-white">
                            Upload Your Full Track
                          </p>
                          {mySampleDurationSeconds > 0 ? (
                            <span className="font-mono text-[11px] font-bold text-[#7A613E] dark:text-[#DFCFAF]">
                              Required: &gt; {formatAudioTime(mySampleDurationSeconds)}
                            </span>
                          ) : null}
                        </div>

                        <input
                          ref={vaultFileInputRef}
                          id={`vault-full-upload-${room.id}`}
                          type="file"
                          accept="audio/*,video/*,.mp3,.m4a,.wav,.aac,.ogg,.flac,.opus,.mp4,.mov,.webm,.m4v"
                          onChange={(e) => void handleVaultFileSelect(e)}
                          disabled={vaultUploading}
                          className="sr-only"
                        />
                        <label
                          htmlFor={`vault-full-upload-${room.id}`}
                          className="flex min-h-[58px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-zinc-300 bg-white px-3 text-center transition-colors hover:border-[var(--aftloz-accent)] dark:border-white/[0.12] dark:bg-[#0B0A0E]"
                        >
                          {vaultFile ? (
                            <>
                              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#8BA695]" />
                              <span className="truncate text-xs font-bold text-[#5F7C6A] dark:text-[#A9C2B2]">
                                {vaultFile.name} ·{' '}
                                {vaultDuration ? formatAudioTime(vaultDuration) : 'Ready'} (
                                {formatFileSize(vaultFile.size)})
                              </span>
                            </>
                          ) : (
                            <>
                              <UploadCloud className="aftloz-accent-text h-4 w-4 shrink-0" />
                              <span className="truncate text-xs font-bold text-zinc-700 dark:text-zinc-200">
                                Select full-length audio or video file
                              </span>
                            </>
                          )}
                        </label>

                        <input
                          type="text"
                          maxLength={120}
                          value={vaultTitle}
                          onChange={(e) => setVaultTitle(e.target.value)}
                          placeholder={isPostOwner ? ownerFullTitle : requesterFullTitle}
                          className="min-h-[38px] w-full rounded-xl border border-zinc-200/80 bg-white px-3 text-xs text-zinc-900 focus:border-[var(--aftloz-accent)] focus:outline-none dark:border-white/[0.08] dark:bg-[#0B0A0E] dark:text-zinc-100"
                        />

                        {vaultUploadPct !== null ? (
                          <div className="aftloz-accent-soft rounded-lg border px-2.5 py-1.5">
                            <div className="flex items-center justify-between text-[10px] font-bold">
                              <span>Sealing in Vault...</span>
                              <span className="font-mono tabular-nums">{vaultUploadPct}%</span>
                            </div>
                            <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                              <div
                                className="aftloz-accent-bg h-full transition-[width] duration-150"
                                style={{width: `${vaultUploadPct}%`}}
                              />
                            </div>
                          </div>
                        ) : null}

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="submit"
                            disabled={vaultUploading || !vaultFile}
                            className="aftloz-accent-bg flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-extrabold hover:brightness-110 disabled:opacity-50"
                          >
                            {vaultUploading ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Lock className="h-4 w-4" />
                            )}
                            <span>
                              {vaultUploading ? 'Uploading...' : 'Seal Full Track in Vault'}
                            </span>
                          </button>

                          <button
                            type="button"
                            disabled={endBusy || vaultUploading}
                            onClick={() => setConfirmEndTrade(true)}
                            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-zinc-200/80 bg-white px-3.5 text-xs font-bold text-zinc-600 transition-colors hover:border-red-500/50 hover:text-red-400 disabled:opacity-50 dark:border-white/[0.08] dark:bg-[#0B0A0E] dark:text-zinc-300"
                          >
                            {endBusy ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <XCircle className="h-4 w-4" />
                            )}
                            <span>End Trade</span>
                          </button>
                        </div>
                      </form>
                    )
                  ) : null}
                </div>
              </div>
            ) : null}

            {/* Step 3: Verify Vault (3x 5s clamped preview slices, downloads disabled until 2/2 confirm) */}
            {showVerify ? (
              <div className="space-y-3">
                <div className="rounded-2xl border border-zinc-200/80 bg-white p-4 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="aftloz-accent-soft flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border">
                        <ShieldCheck className="h-4 w-4" />
                      </div>
                      <div>
                        <h3 className="font-display text-sm font-extrabold text-zinc-900 dark:text-white">
                          Step 3 · Verify Vault
                        </h3>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          Pick 3 spots of your choice on your partner&apos;s full track to verify 5s slices before unlocking downloads.
                        </p>
                      </div>
                    </div>

                    <span className="rounded-lg bg-[#8BA695]/15 px-2.5 py-1 font-mono text-[11px] font-extrabold text-[#5F7C6A] dark:text-[#A9C2B2]">
                      {(room.owner_verify_confirm ? 1 : 0) +
                        (room.requester_verify_confirm ? 1 : 0)}{' '}
                      / 2 Verified
                    </span>
                  </div>

                  {isParticipant ? (
                    <div className="mt-3.5 space-y-3">
                      <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3 dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]">
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <span className="text-xs font-extrabold text-zinc-900 dark:text-white">
                            Partner&apos;s Full Track:{' '}
                            {isPostOwner ? requesterFullTitle : ownerFullTitle}
                          </span>
                          <span className="font-mono text-[10px] text-zinc-500 dark:text-zinc-400">
                            {isPostOwner
                              ? getDisplayName(room.requesterProfile)
                              : getDisplayName(room.ownerProfile)}
                          </span>
                        </div>
                        <VerifyVaultPlayer
                          mediaUrl={isPostOwner ? requesterFullUrl : ownerFullUrl}
                          mediaType={isPostOwner ? requesterFullMediaType : ownerFullMediaType}
                          title={isPostOwner ? requesterFullTitle : ownerFullTitle}
                          initialDurationSeconds={
                            isPostOwner
                              ? room.requester_vault_duration_seconds
                              : room.owner_vault_duration_seconds
                          }
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200/80 bg-zinc-50 px-3.5 py-2.5 text-xs dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]">
                        <span className="text-zinc-600 dark:text-zinc-300">
                          Your sealed track:{' '}
                          <strong className="text-zinc-900 dark:text-white">
                            {isPostOwner ? ownerFullTitle : requesterFullTitle}
                          </strong>
                        </span>
                        <span className="font-mono text-[11px] text-zinc-500">
                          {isDisputed
                            ? 'Paused · Dispute Review'
                            : partnerVerifyConfirmed
                              ? 'Partner confirmed ✓'
                              : 'Partner reviewing...'}
                        </span>
                      </div>

                      {isDisputed ? (
                        <div
                          role="alert"
                          className="space-y-2 rounded-xl border border-red-500/55 bg-red-500/12 p-3.5 text-xs text-red-700 dark:text-red-200"
                        >
                          <div className="flex items-start gap-2.5">
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
                            <div className="min-w-0 flex-1 space-y-1">
                              <p className="font-display text-xs font-extrabold uppercase tracking-wider text-red-600 dark:text-red-300">
                                Trade Dispute Under Owner Review — Downloads Paused
                              </p>
                              <p className="text-[11px] leading-relaxed">
                                <strong>
                                  {getDisplayName(disputeReporterProfile, 'Participant')}
                                </strong>{' '}
                                reported a fake or mismatched track:
                                {disputeReasonText ? (
                                  <span className="mt-1 block rounded-lg border border-red-500/30 bg-white/70 px-2.5 py-1.5 font-medium text-zinc-900 dark:bg-black/35 dark:text-red-100">
                                    &ldquo;{disputeReasonText}&rdquo;
                                  </span>
                                ) : null}
                              </p>
                              {room.counter_dispute_reason ? (
                                <p className="pt-1 text-[11px] leading-relaxed">
                                  <strong>
                                    {getDisplayName(counterReporterProfile, 'Partner')}
                                  </strong>{' '}
                                  counter-reported:
                                  <span className="mt-1 block rounded-lg border border-red-500/30 bg-white/70 px-2.5 py-1.5 font-medium text-zinc-900 dark:bg-black/35 dark:text-red-100">
                                    &ldquo;{room.counter_dispute_reason}&rdquo;
                                  </span>
                                </p>
                              ) : null}
                              <p className="pt-0.5 text-[10px] opacity-85">
                                Downloads remain locked until an Owner cancels the trade or clears the dispute.
                              </p>
                            </div>
                          </div>
                        </div>
                      ) : null}

                      {reportOpen && canSubmitDispute ? (
                        <form
                          onSubmit={(e) => void handleReportFakeVerify(e)}
                          className="space-y-2 rounded-xl border border-red-500/35 bg-red-500/8 p-3"
                        >
                          <label className="block text-xs font-bold text-red-500 dark:text-red-300">
                            {isDisputed
                              ? 'Submit a counter-report with your evidence for Owner review:'
                              : 'Why are you reporting this file as fake or mismatched?'}
                          </label>
                          <input
                            type="text"
                            maxLength={500}
                            value={reportReason}
                            onChange={(e) => setReportReason(e.target.value)}
                            placeholder="e.g. Looped silence, wrong track, or fake file..."
                            className="min-h-[38px] w-full rounded-xl border border-red-500/30 bg-white px-3 text-xs text-zinc-900 focus:outline-none dark:bg-[#0B0A0E] dark:text-white"
                          />
                          <div className="flex items-center gap-2">
                            <button
                              type="submit"
                              disabled={reportBusy || reportReason.trim().length < 3}
                              className="flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-red-500 px-3.5 text-xs font-extrabold text-white hover:brightness-110 disabled:opacity-50"
                            >
                              {reportBusy ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <AlertTriangle className="h-3.5 w-3.5" />
                              )}
                              <span>
                                {isDisputed ? 'Submit Counter-Report' : 'Submit Fake Report'}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setReportOpen(false)}
                              className="min-h-[38px] rounded-xl border border-zinc-300 px-3 text-xs font-bold text-zinc-600 dark:border-white/[0.1] dark:text-zinc-300"
                            >
                              Back
                            </button>
                          </div>
                        </form>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-2.5">
                          <button
                            type="button"
                            disabled={isDisputed || verifyBusy || (isTimedOut && !isOwnerActor)}
                            onClick={() => void handleToggleVerifyConfirm()}
                            className={`flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-extrabold transition-all disabled:cursor-not-allowed disabled:bg-zinc-200 disabled:text-zinc-500 disabled:shadow-none dark:disabled:bg-zinc-800 dark:disabled:text-zinc-500 ${
                              myVerifyConfirmed && !isDisputed
                                ? 'border border-[#34C782]/45 bg-[#34C782]/15 text-[#1F7A50] dark:text-[#7CE0B0]'
                                : 'bg-[#2E8B5F] text-white shadow-sm hover:bg-[#34C782] hover:text-[#09090B] dark:bg-[#34C782] dark:text-[#09090B] dark:hover:brightness-105'
                            }`}
                          >
                            {verifyBusy ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Check className="h-4 w-4" />
                            )}
                            <span>
                              {isDisputed
                                ? 'Paused During Dispute'
                                : myVerifyConfirmed
                                  ? 'Confirmed Real Track ✓'
                                  : 'Confirm Real Track'}
                            </span>
                          </button>

                          {canSubmitDispute ? (
                            <button
                              type="button"
                              disabled={reportBusy}
                              onClick={() => setReportOpen(true)}
                              className="ml-auto inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-zinc-200/80 bg-transparent px-3 text-[11px] font-semibold text-zinc-500 transition-colors hover:border-[#B87A70]/50 hover:bg-[#B87A70]/10 hover:text-[#B87A70] dark:border-white/[0.08] dark:text-zinc-400 dark:hover:text-[#D19E95]"
                            >
                              <AlertTriangle className="h-3.5 w-3.5" />
                              <span>{isDisputed ? 'Counter-Report Fake' : 'Report Fake'}</span>
                            </button>
                          ) : myReportSubmitted ? (
                            <span className="ml-auto inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#B87A70]/35 bg-[#B87A70]/10 px-3 text-[11px] font-semibold text-[#B87A70] dark:text-[#D19E95]">
                              <AlertTriangle className="h-3.5 w-3.5" />
                              <span>Dispute Submitted</span>
                            </span>
                          ) : null}
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="mt-3 text-center text-xs text-zinc-500 dark:text-zinc-400">
                      Both creators are verifying their full tracks before downloads unlock.
                    </p>
                  )}
                </div>
              </div>
            ) : null}

            {/* Stage 1: Side-by-Side Trade Cards */}
            {showSampling ? (
              <div className="space-y-3">
                {isSampling &&
                Boolean(room.accepted_offer_id) &&
                room.requester_lock_in !== room.owner_lock_in ? (
                  <div
                    role="status"
                    className="rounded-2xl border border-[var(--aftloz-accent-border)] bg-[var(--aftloz-accent-soft)] px-4 py-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2.5">
                        <span className="aftloz-accent-soft inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border">
                          <ShieldCheck className="h-4 w-4" />
                        </span>
                        <div>
                          <p className="aftloz-accent-text font-display text-xs font-extrabold uppercase tracking-wider">
                            1 / 2 Approved —{' '}
                            {partnerLockedIn && !myLockedIn
                              ? 'Partner Liked This Demo'
                              : 'You Liked This Demo'}
                          </p>
                          <p className="text-[11px] font-medium text-zinc-700 dark:text-zinc-200">
                            {partnerLockedIn && !myLockedIn
                              ? `${getDisplayName(isPostOwner ? room.requesterProfile : room.ownerProfile)} is locked in. Click Like Demo to unlock Step 2: Full-Track Vault.`
                              : `Waiting for ${getDisplayName(isPostOwner ? room.requesterProfile : room.ownerProfile)} to click Like Demo to unlock Step 2: Full-Track Vault.`}
                          </p>
                        </div>
                      </div>
                      {isParticipant && partnerLockedIn && !myLockedIn ? (
                        <button
                          type="button"
                          disabled={lockBusy || (isTimedOut && !isOwnerActor)}
                          onClick={() => void handleToggleLockIn()}
                          className="aftloz-accent-bg inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-lg px-3.5 text-xs font-bold hover:brightness-110 disabled:opacity-50"
                        >
                          {lockBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Check className="h-3.5 w-3.5" />
                          )}
                          <span>Like Demo (Unlock Step 2)</span>
                        </button>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                <div className="grid gap-3 md:grid-cols-2">
                {/* Owner Track Card */}
                <div className="rounded-2xl border border-zinc-200/80 bg-white p-3.5 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-md border border-[#C9B086]/45 bg-[#C9B086]/12 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#7A613E] dark:text-[#DFCFAF]">
                      Owner Track
                    </span>

                    <span
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold ${
                        room.owner_lock_in
                          ? 'bg-[#8BA695]/15 text-[#5F7C6A] dark:text-[#A9C2B2]'
                          : room.owner_cancel
                            ? 'bg-red-500/15 text-red-400'
                            : 'bg-zinc-100 text-zinc-500 dark:bg-white/[0.06] dark:text-zinc-400'
                      }`}
                    >
                      {room.owner_lock_in
                        ? 'Liked ✓'
                        : room.owner_cancel
                          ? 'Ended'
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
                    <div className="relative shrink-0">
                      <UserAvatar
                        username={room.ownerProfile?.username}
                        avatarUrl={room.ownerProfile?.avatar_url}
                        isOwner={room.ownerProfile?.is_owner === true}
                        size="sm"
                      />
                      <span
                        aria-hidden="true"
                        className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white dark:border-[var(--aftloz-surface)] ${
                          ownerPresenceLive ? 'bg-[#8BA695]' : 'bg-zinc-400 dark:bg-zinc-600'
                        }`}
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-extrabold text-zinc-900 dark:text-white">
                          {getDisplayName(room.ownerProfile)}
                        </span>
                        <ProviderBadge provider={room.ownerProfile?.provider} compact />
                      </div>
                      <p
                        className={`text-[10px] font-semibold ${
                          ownerPresenceLive
                            ? 'text-[#5F7C6A] dark:text-[#A9C2B2]'
                            : 'text-zinc-400 dark:text-zinc-500'
                        }`}
                      >
                        {ownerPresenceLive ? 'In room' : 'Away'}
                      </p>
                    </div>
                  </button>

                  <div className="mt-3 rounded-xl border border-zinc-200/80 bg-zinc-50 p-3 dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex min-w-0 items-center gap-1.5">
                        {targetPreviewMediaType === 'video' ? (
                          <FileVideo className="h-3.5 w-3.5 shrink-0 text-[#DFCFAF]" />
                        ) : (
                          <FileAudio className="aftloz-accent-text h-3.5 w-3.5 shrink-0" />
                        )}
                        <p className="truncate text-xs font-extrabold text-zinc-900 dark:text-white">
                          {targetDisplayTitle}
                        </p>
                      </div>

                      <div className="flex items-center gap-1">
                        {targetGenre ? (
                          <span className="rounded-md border border-zinc-200/80 bg-white px-1.5 py-0.5 text-[10px] font-bold text-zinc-600 dark:border-white/[0.08] dark:bg-[#0B0A0E] dark:text-zinc-300">
                            {targetGenre}
                          </span>
                        ) : null}
                        {isTargetUndetermined && room.targetTrack && userId && provider ? (
                          <button
                            type="button"
                            onClick={handleOpenSuggestTargetGenre}
                            className="inline-flex items-center gap-1 rounded-md border border-[#C9B086]/45 bg-[#C9B086]/12 px-1.5 py-0.5 text-[10px] font-extrabold text-[#7A613E] dark:text-[#DFCFAF]"
                          >
                            <Tag className="h-2.5 w-2.5" />
                            <span>Tag</span>
                          </button>
                        ) : null}
                      </div>
                    </div>

                    {targetPreviewUrl ? (
                      <div className="mt-2.5">
                        {renderTradeMediaPlayer({
                          trackId: room.targetTrack?.id ?? `bounty-${room.id}`,
                          url: targetPreviewUrl,
                          mediaType: targetPreviewMediaType,
                          title: targetDisplayTitle,
                          durationSeconds:
                            room.owner_sample_duration_seconds ??
                            room.targetTrack?.duration_seconds ??
                            null,
                        })}
                      </div>
                    ) : (
                      <p className="mt-2 text-xs text-zinc-500">
                        {room.targetBounty
                          ? `Want List: ${room.targetBounty.looking_for}`
                          : 'Demo unavailable.'}
                      </p>
                    )}
                  </div>
                </div>

                {/* Partner Offer Card */}
                <div className="rounded-2xl border border-zinc-200/80 bg-white p-3.5 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="aftloz-accent-soft rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider">
                        Partner Offer
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {isPostOwner && isSampling ? (
                        <button
                          type="button"
                          disabled={nudging || (isTimedOut && !isOwnerActor)}
                          onClick={() => void handleNudgeAnotherDemo()}
                          className="inline-flex items-center gap-1 rounded-md border border-[#C9B086]/45 bg-[#C9B086]/12 px-2 py-0.5 text-[10px] font-bold text-[#7A613E] hover:bg-[#C9B086]/20 disabled:opacity-50 dark:text-[#DFCFAF]"
                        >
                          {nudging ? (
                            <Loader2 className="h-2.5 w-2.5 animate-spin" />
                          ) : (
                            <RefreshCw className="h-2.5 w-2.5" />
                          )}
                          <span>Ask for Another Demo</span>
                        </button>
                      ) : null}

                      <span
                        className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold ${
                          room.requester_lock_in
                            ? 'bg-[#8BA695]/15 text-[#5F7C6A] dark:text-[#A9C2B2]'
                            : room.requester_cancel
                              ? 'bg-red-500/15 text-red-400'
                              : 'bg-zinc-100 text-zinc-500 dark:bg-white/[0.06] dark:text-zinc-400'
                        }`}
                      >
                        {room.requester_lock_in
                          ? 'Liked ✓'
                          : room.requester_cancel
                            ? 'Ended'
                            : 'Sampling'}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      room.requesterProfile?.username &&
                      onNavigateToProfile(room.requesterProfile.username)
                    }
                    className="mt-2.5 flex items-center gap-2 text-left hover:opacity-85"
                  >
                    <div className="relative shrink-0">
                      <UserAvatar
                        username={room.requesterProfile?.username}
                        avatarUrl={room.requesterProfile?.avatar_url}
                        isOwner={room.requesterProfile?.is_owner === true}
                        size="sm"
                      />
                      <span
                        aria-hidden="true"
                        className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white dark:border-[var(--aftloz-surface)] ${
                          requesterPresenceLive
                            ? 'bg-[#8BA695]'
                            : 'bg-zinc-400 dark:bg-zinc-600'
                        }`}
                      />
                    </div>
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
                      <p
                        className={`text-[10px] font-semibold ${
                          requesterPresenceLive
                            ? 'text-[#5F7C6A] dark:text-[#A9C2B2]'
                            : 'text-zinc-400 dark:text-zinc-500'
                        }`}
                      >
                        {requesterPresenceLive ? 'In room' : 'Away'}
                      </p>
                    </div>
                  </button>

                  {/* Submitted Offers */}
                  <div className="mt-3 max-h-[250px] space-y-2 overflow-y-auto pr-0.5">
                    {room.offers.length === 0 ? (
                      submittingOffer || uploadProgress !== null ? null : (
                        <div className="rounded-xl border border-dashed border-zinc-300 bg-zinc-50 p-3.5 text-center dark:border-white/[0.1] dark:bg-[var(--aftloz-surface)]">
                          <p className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                            No demo offers yet
                          </p>
                        </div>
                      )
                    ) : (
                      room.offers.map((offer, offerIdx) => {
                        const isSelectedAccepted =
                          offer.id === room.accepted_offer_id ||
                          offer.status === 'accepted';
                        const reviewing = reviewingOfferId === offer.id;

                        return (
                          <div
                            key={offer.id}
                            className={`rounded-xl border p-2.5 ${
                              isSelectedAccepted
                                ? 'border-[#8BA695]/55 bg-[#8BA695]/8'
                                : offer.status === 'rejected'
                                  ? 'border-zinc-200/70 bg-zinc-50/70 opacity-65 dark:border-white/[0.06] dark:bg-[var(--aftloz-surface)]'
                                  : 'border-zinc-200/80 bg-zinc-50 dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex min-w-0 items-center gap-1.5">
                                <span className="rounded bg-zinc-200 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-zinc-700 dark:bg-white/[0.08] dark:text-zinc-300">
                                  #{offerIdx + 1}
                                </span>
                                {offer.media_type === 'video' ? (
                                  <FileVideo className="h-3.5 w-3.5 shrink-0 text-[#DFCFAF]" />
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
                                    ? 'bg-[#8BA695]/20 text-[#5F7C6A] dark:text-[#A9C2B2]'
                                    : offer.status === 'rejected'
                                      ? 'bg-red-500/15 text-red-400'
                                      : 'bg-[#C9B086]/15 text-[#7A613E] dark:text-[#DFCFAF]'
                                }`}
                              >
                                {isSelectedAccepted ? 'Accepted' : offer.status}
                              </span>
                            </div>

                            <div className="mt-2">
                              {renderTradeMediaPlayer({
                                trackId: offer.id,
                                url: offer.media_url,
                                mediaType: offer.media_type,
                                title: offer.title,
                                durationSeconds: offer.duration_seconds ?? null,
                              })}
                            </div>

                            {isPostOwner &&
                            isSampling &&
                            offer.status === 'pending' ? (
                              <div className="mt-2 flex gap-2">
                                <button
                                  type="button"
                                  disabled={reviewing || (isTimedOut && !isOwnerActor)}
                                  onClick={() =>
                                    void handleReviewOffer(
                                      offer.id,
                                      offer.title,
                                      'accepted',
                                    )
                                  }
                                  className="flex min-h-[34px] flex-1 items-center justify-center gap-1 rounded-lg bg-[#8BA695] px-3 text-xs font-extrabold text-white hover:brightness-110 disabled:opacity-50"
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
                                  disabled={reviewing || (isTimedOut && !isOwnerActor)}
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
                    cropAudioFile ? (
                      <div className="mt-3 border-t border-zinc-200/80 pt-3 dark:border-white/[0.07]">
                        <AudioTrimStudio
                          file={cropAudioFile}
                          fallbackDuration={cropAudioDur}
                          headingLabel="Select 15s – 20s Offer Snippet"
                          onCancel={() => {
                            resetOfferUploadState();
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
                    ) : cropVideoFile ? (
                      <div className="mt-3 border-t border-zinc-200/80 pt-3 dark:border-white/[0.07]">
                        <VideoTrimStudio
                          file={cropVideoFile}
                          fallbackDuration={cropVideoDur}
                          headingLabel="Select 15s – 20s Offer Snippet"
                          onCancel={() => {
                            resetOfferUploadState();
                          }}
                          onConfirmTrim={({
                            trimmedUrl,
                            publicId,
                            bytes,
                            durationSeconds,
                            originalFilename,
                          }) => {
                            const sourceVid = cropVideoFile;
                            setCropVideoFile(null);
                            setCropVideoDur(null);
                            setUploadFile(sourceVid);
                            setSnippetDuration(durationSeconds);
                            setTrimmedAsset({
                              secure_url: trimmedUrl,
                              public_id: publicId,
                              bytes,
                              duration: durationSeconds,
                            });
                            if (!uploadTitle.trim()) {
                              setUploadTitle(
                                buildAutoTitleFromFilename(originalFilename),
                              );
                            }
                          }}
                        />
                      </div>
                    ) : (
                      <form
                        onSubmit={handleSubmitOffer}
                        className="mt-3 space-y-2 border-t border-zinc-200/80 pt-3 dark:border-white/[0.07]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-zinc-800 dark:text-zinc-200">
                            Send Demo Offer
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
                              onChange={(e) => void handleFileSelect(e)}
                              disabled={submittingOffer}
                              className="sr-only"
                            />
                            <label
                              htmlFor={`duel-offer-file-${room.id}`}
                              className="flex min-h-[54px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-zinc-300 bg-zinc-50 px-3 text-center transition-colors hover:border-[#C9B086]/60 dark:border-white/[0.1] dark:bg-[var(--aftloz-surface)]"
                            >
                              {uploadFile || trimmedAsset ? (
                                <>
                                  <Scissors className="aftloz-accent-text h-4 w-4 shrink-0" />
                                  <span className="truncate text-xs font-bold text-[#5F7C6A] dark:text-[#A9C2B2]">
                                    {uploadFile?.name ?? uploadTitle ?? 'Trimmed Offer'} ·{' '}
                                    {snippetDuration
                                      ? `${Math.round(snippetDuration)}s demo`
                                      : 'Snippet'}
                                    {uploadFile ? ` (${formatFileSize(uploadFile.size)})` : ''}
                                  </span>
                                </>
                              ) : (
                                <>
                                  <UploadCloud className="aftloz-accent-text h-4 w-4 shrink-0" />
                                  <span className="truncate text-xs font-bold text-zinc-700 dark:text-zinc-200">
                                    Drop a short demo (&le;20s, or trim longer)
                                  </span>
                                </>
                              )}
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
                            (isTimedOut && !isOwnerActor) ||
                            (offerSource === 'upload' && !uploadFile && !trimmedAsset) ||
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
              </div>
            ) : null}
                </motion.div>
              )}
            </AnimatePresence>

          </div>
        </div>

        {/* RIGHT (~38%): Docked Self-Contained Trade Chat */}
        <aside
          aria-label="Trade Chat"
          className={`min-h-0 flex-col rounded-2xl border border-zinc-200/80 bg-white p-3.5 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)] lg:h-full ${
            mobilePane === 'stage' ? 'hidden lg:flex' : 'flex h-[460px]'
          }`}
        >
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-zinc-200/80 pb-2.5 dark:border-white/[0.07]">
            <div className="flex items-center gap-2">
              <MessageCircle className="aftloz-accent-text h-4 w-4" />
              <h3 className="font-display text-xs font-extrabold uppercase tracking-wider text-zinc-900 dark:text-white">
                Trade Chat
              </h3>
            </div>
            {displayMessages.length > 0 ? (
              <span className="rounded-md bg-zinc-100 px-2 py-0.5 font-mono text-[10px] font-bold tabular-nums text-zinc-500 dark:bg-white/[0.06] dark:text-zinc-300">
                {displayMessages.length}
              </span>
            ) : null}
          </div>

          <div className="mt-2.5 min-h-0 flex-1 space-y-2.5 overflow-y-auto rounded-xl border border-zinc-200/80 bg-zinc-50 p-3 dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]">
            {displayMessages.length === 0 ? (
              <p className="py-10 text-center text-xs text-zinc-500 dark:text-zinc-400">
                {isParticipant
                  ? 'Discuss demos or swap details here.'
                  : 'Viewing trade room.'}
              </p>
            ) : (
              displayMessages.map((msg) => {
                const isMine = Boolean(
                  userId &&
                    provider &&
                    msg.sender_id === userId &&
                    msg.sender_provider === provider,
                );
                return (
                  <div
                    key={msg.id}
                    className={`aftloz-chat-enter flex items-start gap-2 ${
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
                          : 'border border-zinc-200/80 bg-white text-zinc-800 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)] dark:text-zinc-200'
                      }`}
                    >
                      <p className="text-[10px] font-bold text-zinc-500 dark:text-zinc-400">
                        {getDisplayName(msg.senderProfile)} ·{' '}
                        {formatRelativeTime(msg.created_at)}
                      </p>
                      {msg.body ? (
                        <p className="mt-0.5 whitespace-pre-wrap break-words leading-relaxed">
                          {msg.body}
                        </p>
                      ) : null}
                      <RichMediaAttachment
                        mediaUrl={msg.media_url}
                        mediaType={msg.media_type}
                        compact
                      />
                    </div>
                  </div>
                );
              })
            )}
            <div ref={chatEndRef} />
          </div>

          {!isCancelled && isParticipant ? (
            <div className="mt-2.5 shrink-0 space-y-2">
              <div className="flex flex-wrap gap-1.5">
                {QUICK_CHAT_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    disabled={sendingChat || (isTimedOut && !isOwnerActor)}
                    onClick={() => void sendMessageText(chip)}
                    className="min-h-[28px] rounded-lg border border-zinc-200/80 bg-zinc-50 px-2.5 text-[11px] font-bold text-zinc-700 transition-colors hover:border-[var(--aftloz-accent)] hover:text-[var(--aftloz-accent)] disabled:opacity-50 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)] dark:text-zinc-300"
                  >
                    {chip}
                  </button>
                ))}
              </div>

              {attachedMedia ? (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200/80 bg-zinc-50 px-2.5 py-1.5 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)]">
                  <div className="flex min-w-0 items-center gap-2">
                    <img
                      src={attachedMedia.url}
                      alt={attachedMedia.title}
                      referrerPolicy="no-referrer"
                      className="h-8 w-8 shrink-0 rounded-lg object-cover"
                    />
                    <span className="truncate text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">
                      {attachedMedia.title}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAttachedMedia(null)}
                    aria-label="Remove attachment"
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-zinc-400 hover:text-zinc-900 dark:hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : null}

              <form onSubmit={handleSendChat} className="flex items-center gap-2">
                <KlipyPicker
                  isOpen={showKlipyPicker}
                  customerId={userId}
                  align="right"
                  compactButton
                  onToggle={() => setShowKlipyPicker((prev) => !prev)}
                  onClose={() => setShowKlipyPicker(false)}
                  onSelectMedia={(media) => {
                    void sendMessageText(chatText, {
                      url: media.url,
                      type: media.type,
                    });
                  }}
                />
                <input
                  type="text"
                  maxLength={1000}
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                  disabled={isTimedOut && !isOwnerActor}
                  placeholder={
                    isTimedOut && !isOwnerActor
                      ? 'Muted while timed out'
                      : 'Message your trade partner...'
                  }
                  className="min-h-[40px] min-w-0 flex-1 rounded-xl border border-zinc-200/80 bg-zinc-50 px-3 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[var(--aftloz-accent)] focus:outline-none disabled:opacity-60 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)] dark:text-zinc-100"
                />
                <button
                  type="submit"
                  disabled={
                    sendingChat ||
                    (!chatText.trim() && !attachedMedia) ||
                    (isTimedOut && !isOwnerActor)
                  }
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
      {userId && provider ? (
        <SuggestGenreModal
          track={suggestingGenreTrack}
          userId={userId}
          provider={provider}
          approvedGenres={approvedGenres}
          onClose={() => setSuggestingGenreTrack(null)}
        />
      ) : null}

      {/* Owner Confirmation Modal: Offer Full Track for Free */}
      {freeOfferOpen && isPostOwner ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="free-offer-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <form
            onSubmit={(e) => void handleConfirmFreeOffer(e)}
            className="aftloz-card w-full max-w-md space-y-4 rounded-2xl border border-zinc-200/80 p-5 shadow-2xl dark:border-white/[0.1]"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#C9B086]/45 bg-[#F0BA4A]/15 text-[#8A6116] dark:text-[#F0BA4A]">
                  <Gift className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h3
                    id="free-offer-modal-title"
                    className="font-display text-sm font-bold text-zinc-900 dark:text-white"
                  >
                    Offer Track for Free?
                  </h3>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Skip requiring {getDisplayName(room.requesterProfile)}&apos;s demo and unlock your full track directly.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={freeOfferBusy}
                onClick={() => setFreeOfferOpen(false)}
                aria-label="Close modal"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/[0.06]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2.5">
              <input
                ref={freeOfferInputRef}
                id={`free-offer-file-${room.id}`}
                type="file"
                accept="audio/*,video/*,.mp3,.m4a,.wav,.aac,.ogg,.flac,.opus,.mp4,.mov,.webm,.m4v"
                onChange={(e) => void handleFreeOfferFileSelect(e)}
                disabled={freeOfferBusy}
                className="sr-only"
              />
              <label
                htmlFor={`free-offer-file-${room.id}`}
                className="flex min-h-[60px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-zinc-300 bg-zinc-50 px-3 text-center transition-colors hover:border-[var(--aftloz-accent)] dark:border-white/[0.12] dark:bg-[var(--aftloz-bg)]"
              >
                {freeOfferFile ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[#8BA695]" />
                    <span className="truncate text-xs font-semibold text-[#5F7C6A] dark:text-[#A9C2B2]">
                      {freeOfferFile.name}
                      {freeOfferDuration ? ` · ${formatAudioTime(freeOfferDuration)}` : ''}
                    </span>
                  </>
                ) : (
                  <>
                    <UploadCloud className="aftloz-accent-text h-4 w-4 shrink-0" />
                    <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-200">
                      Upload full track to unlock
                    </span>
                  </>
                )}
              </label>

              <input
                type="text"
                maxLength={120}
                value={freeOfferTitle}
                onChange={(e) => setFreeOfferTitle(e.target.value)}
                placeholder={ownerFullTitle}
                className="min-h-[38px] w-full rounded-xl border border-zinc-200/80 bg-zinc-50 px-3 text-xs text-zinc-900 focus:border-[var(--aftloz-accent)] focus:outline-none dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-100"
              />

              {freeOfferPct !== null ? (
                <div className="aftloz-accent-soft rounded-lg border px-2.5 py-1.5">
                  <div className="flex items-center justify-between text-[10px] font-bold">
                    <span>Uploading full track...</span>
                    <span className="font-mono tabular-nums">{freeOfferPct}%</span>
                  </div>
                  <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                    <div
                      className="aftloz-accent-bg h-full transition-[width] duration-150"
                      style={{width: `${freeOfferPct}%`}}
                    />
                  </div>
                </div>
              ) : null}
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={freeOfferBusy}
                onClick={() => setFreeOfferOpen(false)}
                className="min-h-[38px] rounded-xl px-4 text-xs font-semibold text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-white/[0.06]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={freeOfferBusy || !freeOfferFile}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#C9B086] px-4 text-xs font-extrabold text-[#1A1409] hover:bg-[#F0BA4A] disabled:cursor-not-allowed disabled:opacity-45"
              >
                {freeOfferBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Unlock className="h-3.5 w-3.5" />
                )}
                <span>{freeOfferBusy ? 'Unlocking...' : 'Confirm & Unlock Free'}</span>
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {confirmEndTrade ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="end-trade-confirm-title"
          onClick={() => {
            if (!endBusy) setConfirmEndTrade(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="aftloz-card w-full max-w-sm space-y-4 rounded-2xl border border-zinc-200/80 p-5 shadow-2xl dark:border-white/[0.1]"
          >
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#B87A70]/40 bg-[#B87A70]/12 text-[#B87A70] dark:text-[#D19E95]">
                <XCircle className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <h3
                  id="end-trade-confirm-title"
                  className="font-display text-sm font-bold text-zinc-900 dark:text-white"
                >
                  End this trade?
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                  Sealed tracks stay private and will not be revealed. This closes the trade room for both creators.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={endBusy}
                onClick={() => setConfirmEndTrade(false)}
                className="min-h-[38px] rounded-xl px-4 text-xs font-semibold text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-white/[0.06]"
              >
                Keep Trading
              </button>
              <button
                type="button"
                disabled={endBusy}
                onClick={() => void handleEndTradeNow()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#8C5249] px-4 text-xs font-extrabold text-white hover:brightness-110 disabled:opacity-50"
              >
                {endBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <XCircle className="h-3.5 w-3.5" />
                )}
                <span>End Trade</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
