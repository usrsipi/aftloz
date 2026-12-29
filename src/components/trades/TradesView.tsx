import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  Clock,
  FileAudio,
  FileVideo,
  ListMusic,
  Loader2,
  LogIn,
  Plus,
  Scissors,
  Send,
  ShieldCheck,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import {AnimatePresence, motion, useReducedMotion} from 'motion/react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import {useToast} from '../../context/ToastContext';
import {formatFileSize, formatRelativeTime} from '../../lib/formatters';
import {getDisplayName} from '../../lib/profileDisplay';
import {
  AUDIO_EXTENSION_REGEX,
  MAX_SNIPPET_SECONDS,
  VIDEO_EXTENSION_REGEX,
  buildAutoTitleFromFilename,
} from '../../lib/validation';
import {
  isRoomDeletedForUser,
  resolveTradeRoomStage,
  tradeService,
} from '../../services/tradeService';
import {uploadService} from '../../services/uploadService';
import {
  DEFAULT_GENRES,
  UNDETERMINED_GENRE,
  type AuthProviderType,
  type CloudinaryUploadResult,
  type MediaType,
  type TrackWithDetails,
  type TradeBountyRecord,
  type TradeOfferWithDetails,
  type TradeRoomWithDetails,
} from '../../types/database';
import {UserAvatar} from '../layout/UserAvatar';
import {AudioTrimStudio} from '../tradez/AudioTrimStudio';
import {VideoSnippetPlayer} from '../tradez/VideoSnippetPlayer';
import {VideoTrimStudio} from '../tradez/VideoTrimStudio';
import {WaveformPlayer} from '../tradez/WaveformPlayer';
import {TradeDuelArena} from './TradeDuelArena';
import {TradeOfferModal} from './TradeOfferModal';

interface TradesViewProps {
  userId: string | null;
  provider: AuthProviderType | null;
  isOwnerActor?: boolean;
  isTimedOut?: boolean;
  completedTradesCount?: number;
  approvedGenres?: string[];
  initialSubTab?: 'trades' | 'bounties';
  initialRoomId?: string | null;
  onClearInitialRoomId?: () => void;
  onTradeCompleted?: () => void;
  onActiveRoomChange?: (isOpen: boolean) => void;
  onJumpToTrack?: (trackId: string, mediaType?: MediaType) => void;
  onNavigateToProfile: (username: string) => void;
  onOpenSignIn: (reason: string) => void;
  embedded?: boolean;
}

type TradesSubTab = 'trades' | 'bounties' | 'requests' | 'history';

const MAX_LOOKING_FOR_PREVIEW_SECONDS = 60;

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

function isRoomDisputed(room: TradeRoomWithDetails): boolean {
  return (
    room.status === 'active' &&
    Boolean(room.disputed_by_id || room.verify_reported_by)
  );
}

export function TradesView({
  userId,
  provider,
  isOwnerActor = false,
  isTimedOut = false,
  completedTradesCount,
  approvedGenres = [...DEFAULT_GENRES],
  initialSubTab,
  initialRoomId = null,
  onClearInitialRoomId,
  onTradeCompleted,
  onActiveRoomChange,
  onJumpToTrack,
  onNavigateToProfile,
  onOpenSignIn,
  embedded = false,
}: TradesViewProps) {
  const prefersReducedMotion = useReducedMotion();
  const {showError, showSuccess, upsertProgressToast, dismissToast} = useToast();
  const [subTab, setSubTab] = useState<TradesSubTab>(initialSubTab ?? 'trades');
  const [offers, setOffers] = useState<TradeOfferWithDetails[]>([]);
  const [rooms, setRooms] = useState<TradeRoomWithDetails[]>([]);
  const [publicTrades, setPublicTrades] = useState<TradeRoomWithDetails[]>([]);
  const [bounties, setBounties] = useState<TradeBountyRecord[]>([]);

  const [activeRoomId, setActiveRoomId] = useState<string | null>(initialRoomId);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteHistoryId, setConfirmDeleteHistoryId] = useState<string | null>(
    null,
  );
  const [enterRoomPrompt, setEnterRoomPrompt] = useState<{
    roomId: string;
    partnerName: string;
  } | null>(null);

  // Two-sided Want List form state
  const [showBountyForm, setShowBountyForm] = useState(false);
  const [lookingFor, setLookingFor] = useState('');
  const [lookingFile, setLookingFile] = useState<File | null>(null);
  const [lookingMediaType, setLookingMediaType] = useState<MediaType>('audio');
  const [offeringSummary, setOfferingSummary] = useState('');
  const [bountyGenre, setBountyGenre] = useState<string>(UNDETERMINED_GENRE);
  const [postingBounty, setPostingBounty] = useState(false);
  const [readingBountyMedia, setReadingBountyMedia] = useState(false);
  const [bountyUploadProgress, setBountyUploadProgress] = useState<{
    pct: number;
    label: string;
  } | null>(null);

  // Offering snippet + vault upload state for Want List
  const [offeringSnippetFile, setOfferingSnippetFile] = useState<File | null>(null);
  const [offeringMediaType, setOfferingMediaType] = useState<MediaType>('audio');
  const [offeringTitle, setOfferingTitle] = useState('');
  const [offeringSnippetDuration, setOfferingSnippetDuration] = useState<number | null>(
    null,
  );
  const [offeringFullDuration, setOfferingFullDuration] = useState<number | null>(null);
  const [offeringFullAsset, setOfferingFullAsset] =
    useState<CloudinaryUploadResult | null>(null);
  const [offeringVideoTrimmedAsset, setOfferingVideoTrimmedAsset] =
    useState<CloudinaryUploadResult | null>(null);
  const [bountyCropAudioFile, setBountyCropAudioFile] = useState<File | null>(null);
  const [bountyCropAudioDur, setBountyCropAudioDur] = useState<number | null>(null);
  const [bountyCropVideoFile, setBountyCropVideoFile] = useState<File | null>(null);
  const [bountyCropVideoDur, setBountyCropVideoDur] = useState<number | null>(null);

  const lookingInputRef = useRef<HTMLInputElement | null>(null);
  const offeringInputRef = useRef<HTMLInputElement | null>(null);
  const bountyEpochRef = useRef(0);
  const bountySubmittingRef = useRef(false);
  const bountyFullUploadPromiseRef = useRef<Promise<CloudinaryUploadResult | null> | null>(
    null,
  );

  const [bountyOfferTarget, setBountyOfferTarget] = useState<{
    track: TrackWithDetails;
    bountyId: string;
  } | null>(null);

  useEffect(() => {
    if (initialSubTab) {
      setSubTab(initialSubTab);
    }
  }, [initialSubTab]);

  const loadTrades = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const [publicList, bountyList, offerList, roomList] = await Promise.all([
          tradeService.fetchPublicDuels(12).catch(() => []),
          tradeService.fetchBounties().catch(() => []),
          userId && provider
            ? tradeService.fetchTradesForUser(userId, provider)
            : Promise.resolve([]),
          userId && provider
            ? tradeService.fetchTradeRoomsForUser(userId, provider)
            : Promise.resolve([]),
        ]);

        setPublicTrades(publicList);
        setBounties(bountyList);
        setOffers(offerList);
        setRooms(roomList);
      } catch (err) {
        if (!silent) showError('Could not load trades', err);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [userId, provider, showError],
  );

  useEffect(() => {
    void tradeService.purgeExpiredTradeRooms();
  }, []);

  useEffect(() => {
    void loadTrades(false);
  }, [loadTrades]);

  useEffect(() => {
    if (initialRoomId) {
      setActiveRoomId(initialRoomId);
      if (!rooms.some((r) => r.id === initialRoomId)) {
        void tradeService
          .fetchTradeRoomById(
            initialRoomId,
            userId ?? undefined,
            provider ?? undefined,
          )
          .then((fetched) => {
            if (fetched) {
              setRooms((prev) => [
                fetched,
                ...prev.filter((r) => r.id !== fetched.id),
              ]);
            }
          })
          .catch(() => undefined);
      }
      onClearInitialRoomId?.();
    }
  }, [initialRoomId, onClearInitialRoomId, rooms, userId, provider]);

  useEffect(() => {
    if (!userId || !provider) {
      return;
    }

    const unsubTrades = tradeService.subscribeToTradesRealtime(
      userId,
      provider,
      () => {
        void loadTrades(true);
      },
    );

    return () => {
      unsubTrades();
    };
  }, [userId, provider, loadTrades]);

  const activeTrades = useMemo(
    () => rooms.filter((r) => r.status === 'active'),
    [rooms],
  );

  const disputedActiveTrades = useMemo(
    () => activeTrades.filter((r) => isRoomDisputed(r)),
    [activeTrades],
  );

  const otherActiveTrades = useMemo(() => {
    const myIds = new Set(rooms.map((r) => r.id));
    return publicTrades.filter((r) => r.status === 'active' && !myIds.has(r.id));
  }, [publicTrades, rooms]);

  const finishedTrades = useMemo(
    () =>
      rooms.filter(
        (r) =>
          (r.status === 'completed' || r.status === 'cancelled') &&
          (!userId || !provider || !isRoomDeletedForUser(r, userId, provider)),
      ),
    [rooms, userId, provider],
  );

  const resolvedCompletedCount = useMemo(
    () => finishedTrades.filter((r) => r.status === 'completed').length,
    [finishedTrades],
  );

  const incomingOffers = useMemo(
    () =>
      offers.filter(
        (o) =>
          o.recipient_id === userId &&
          o.recipient_provider === provider &&
          o.status === 'pending',
      ),
    [offers, userId, provider],
  );

  const sentOffers = useMemo(
    () =>
      offers.filter(
        (o) =>
          o.sender_id === userId &&
          o.sender_provider === provider &&
          o.status !== 'accepted',
      ),
    [offers, userId, provider],
  );

  useEffect(() => {
    if (
      !initialSubTab &&
      userId &&
      !loading &&
      activeTrades.length === 0 &&
      incomingOffers.length > 0
    ) {
      setSubTab((prev) => (prev === 'trades' ? 'requests' : prev));
    }
  }, [initialSubTab, userId, loading, activeTrades.length, incomingOffers.length]);

  const selectedRoom = useMemo(
    () =>
      activeRoomId
        ? rooms.find((r) => r.id === activeRoomId) ??
          publicTrades.find((r) => r.id === activeRoomId) ??
          null
        : null,
    [rooms, publicTrades, activeRoomId],
  );

  useEffect(() => {
    onActiveRoomChange?.(Boolean(selectedRoom));
  }, [selectedRoom, onActiveRoomChange]);

  useEffect(() => {
    return () => {
      onActiveRoomChange?.(false);
    };
  }, [onActiveRoomChange]);

  const resetBountyMedia = () => {
    bountyEpochRef.current += 1;
    bountyFullUploadPromiseRef.current = null;
    setLookingFile(null);
    setOfferingSnippetFile(null);
    setOfferingTitle('');
    setOfferingSnippetDuration(null);
    setOfferingFullDuration(null);
    setOfferingFullAsset(null);
    setOfferingVideoTrimmedAsset(null);
    setBountyCropAudioFile(null);
    setBountyCropAudioDur(null);
    setBountyCropVideoFile(null);
    setBountyCropVideoDur(null);
    if (lookingInputRef.current) lookingInputRef.current.value = '';
    if (offeringInputRef.current) offeringInputRef.current.value = '';
  };

  useEffect(() => {
    if (!showBountyForm) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !postingBounty) {
        setShowBountyForm(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showBountyForm, postingBounty]);

  const handleOpenRoomById = async (roomId: string) => {
    setActiveRoomId(roomId);
    try {
      const fetched = await tradeService.fetchTradeRoomById(
        roomId,
        userId ?? undefined,
        provider ?? undefined,
      );
      if (fetched) {
        setRooms((prev) => [fetched, ...prev.filter((r) => r.id !== fetched.id)]);
      }
    } catch {
      // Non-fatal
    }
  };

  const handleRespond = async (
    offer: TradeOfferWithDetails,
    status: 'accepted' | 'declined',
  ) => {
    if (!userId || !provider) return;
    if (isTimedOut && !isOwnerActor) {
      showError('Timed out', 'You are currently muted.');
      return;
    }
    setBusyId(offer.id);
    try {
      const result = await tradeService.respondToTradeOffer({
        offer,
        status,
        responderId: userId,
        responderProvider: provider,
        isOwnerActor,
      });
      setOffers((prev) =>
        prev.map((o) =>
          o.id === offer.id ? {...o, status, roomId: result.roomId} : o,
        ),
      );
      if (status === 'accepted' && result.roomId) {
        showSuccess('Trade accepted!', 'Choose whether to enter the trading room now.');
        void loadTrades(true);
        setEnterRoomPrompt({
          roomId: result.roomId,
          partnerName: getDisplayName(offer.senderProfile),
        });
      } else {
        showSuccess('Trade request declined');
      }
    } catch (err) {
      showError('Could not update trade request', err);
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteOffer = async (offerId: string) => {
    setBusyId(offerId);
    try {
      await tradeService.deleteTradeOffer(offerId);
      setOffers((prev) => prev.filter((o) => o.id !== offerId));
      showSuccess('Trade request removed');
    } catch (err) {
      showError('Could not remove request', err);
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteHistoryRoom = async (room: TradeRoomWithDetails) => {
    if (!userId || !provider) return;
    setBusyId(room.id);
    try {
      await tradeService.deleteHistoryRoom(room, userId, provider);
      const isOwner = room.owner_id === userId && room.owner_provider === provider;
      setRooms((prev) =>
        prev.map((r) =>
          r.id === room.id
            ? isOwner
              ? {...r, deleted_by_owner: true}
              : {...r, deleted_by_requester: true}
            : r,
        ),
      );
      setConfirmDeleteHistoryId(null);
      showSuccess('Removed from your history');
    } catch (err) {
      showError('Could not remove history item', err);
    } finally {
      setBusyId(null);
    }
  };

  const handleLookingFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const detected = detectMediaType(file);
    if (!detected) {
      showError(
        'Unsupported format',
        'Pick an audio (.mp3, .m4a, .wav, .aac, .ogg) or video (.mp4, .mov, .webm) clip.',
      );
      if (lookingInputRef.current) lookingInputRef.current.value = '';
      return;
    }
    const validation =
      detected === 'video'
        ? uploadService.validateVideoFile(file)
        : uploadService.validateAudioFile(file);
    if (!validation.valid) {
      showError('Invalid file', validation.error);
      if (lookingInputRef.current) lookingInputRef.current.value = '';
      return;
    }
    setReadingBountyMedia(true);
    try {
      await uploadService.verifyFileReadable(file);
      const dur = await uploadService.extractDurationSeconds(file, detected);
      if (dur !== null && dur > MAX_LOOKING_FOR_PREVIEW_SECONDS + 0.5) {
        showError(
          'Preview clip too long',
          'Reference clips for Looking For should be 60 seconds or shorter.',
        );
        if (lookingInputRef.current) lookingInputRef.current.value = '';
        return;
      }
      setLookingMediaType(detected);
      setLookingFile(file);
    } catch (err) {
      showError('Could not read clip', err);
      if (lookingInputRef.current) lookingInputRef.current.value = '';
    } finally {
      setReadingBountyMedia(false);
    }
  };


  const handleOfferingFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const detected = detectMediaType(file);
    if (!detected) {
      showError(
        'Unsupported format',
        'Pick an audio (.mp3, .m4a, .wav, .aac, .ogg) or video (.mp4, .mov, .webm) track.',
      );
      if (offeringInputRef.current) offeringInputRef.current.value = '';
      return;
    }
    const validation =
      detected === 'video'
        ? uploadService.validateVideoFile(file)
        : uploadService.validateAudioFile(file);
    if (!validation.valid) {
      showError('Invalid file', validation.error);
      if (offeringInputRef.current) offeringInputRef.current.value = '';
      return;
    }
    setReadingBountyMedia(true);
    try {
      await uploadService.verifyFileReadable(file);
      const dur = await uploadService.extractDurationSeconds(file, detected);

      bountyEpochRef.current += 1;
      bountyFullUploadPromiseRef.current = null;
      setOfferingMediaType(detected);
      setOfferingFullDuration(dur);
      setOfferingFullAsset(null);
      setOfferingVideoTrimmedAsset(null);
      if (!offeringTitle.trim()) {
        setOfferingTitle(buildAutoTitleFromFilename(file.name));
      }

      const needsTrim = dur !== null && dur > MAX_SNIPPET_SECONDS + 0.5;
      if (needsTrim) {
        if (detected === 'audio') {
          setBountyCropAudioFile(file);
          setBountyCropAudioDur(dur);
          setBountyCropVideoFile(null);
        } else {
          setBountyCropVideoFile(file);
          setBountyCropVideoDur(dur);
          setBountyCropAudioFile(null);
        }
        return;
      }

      // Short demo (<=20s) attaches cleanly
      setBountyCropAudioFile(null);
      setBountyCropVideoFile(null);
      setOfferingSnippetFile(file);
      setOfferingSnippetDuration(dur);
    } catch (err) {
      showError('Could not read file', err);
      if (offeringInputRef.current) offeringInputRef.current.value = '';
    } finally {
      setReadingBountyMedia(false);
    }
  };

  const handleCreateBounty = async (e: FormEvent) => {
    e.preventDefault();
    if (!userId || !provider) {
      onOpenSignIn('Sign in to post to the Want List.');
      return;
    }
    if (isTimedOut && !isOwnerActor) {
      showError('Timed out', 'You are currently muted.');
      return;
    }
    if (bountySubmittingRef.current || postingBounty || readingBountyMedia) return;

    const toastId =
      lookingFile || offeringSnippetFile || offeringVideoTrimmedAsset
        ? 'wantlist-upload'
        : null;
    bountySubmittingRef.current = true;
    setPostingBounty(true);
    setBountyUploadProgress({pct: 5, label: 'Preparing bounty...'});
    try {
      let lookingForMediaUrl: string | null = null;
      let offeringMediaUrl: string | null = null;
      let offeringFullMediaUrl: string | null = null;
      let offeringFullCloudinaryPublicId: string | null = null;

      if (lookingFile) {
        setBountyUploadProgress({pct: 12, label: 'Uploading reference clip...'});
        upsertProgressToast(toastId, 'Uploading Want List clip...', 'Uploading preview', 15);
        const signed = await uploadService.fetchSignedUploadPayload();
        const uploaded = await uploadService.uploadMediaToCloudinary(
          lookingFile,
          signed,
          (pct) => {
            const clamped = Math.max(12, Math.min(96, pct));
            setBountyUploadProgress({pct: clamped, label: 'Uploading reference clip...'});
            upsertProgressToast(
              toastId,
              'Uploading Want List clip...',
              `Uploading preview (${clamped}%)`,
              clamped,
            );
          },
        );
        lookingForMediaUrl = uploaded.secure_url;
      }

      if (offeringMediaType === 'video' && offeringVideoTrimmedAsset) {
        offeringMediaUrl = offeringVideoTrimmedAsset.secure_url;
        if (offeringFullAsset) {
          offeringFullMediaUrl = offeringFullAsset.secure_url;
          offeringFullCloudinaryPublicId = offeringFullAsset.public_id;
        }
      } else if (offeringSnippetFile) {
        setBountyUploadProgress({pct: 20, label: 'Uploading offering demo...'});
        upsertProgressToast(toastId, 'Uploading offering demo...', 'Uploading snippet', 25);
        const signed = await uploadService.fetchSignedUploadPayload();
        const uploadedSnippet = await uploadService.uploadMediaToCloudinary(
          offeringSnippetFile,
          signed,
          (pct) => {
            const clamped = Math.max(20, Math.min(98, pct));
            setBountyUploadProgress({pct: clamped, label: 'Uploading offering demo...'});
            upsertProgressToast(
              toastId,
              'Uploading offering demo...',
              `Uploading snippet (${clamped}%)`,
              clamped,
            );
          },
        );
        offeringMediaUrl = uploadedSnippet.secure_url;
      }

      setBountyUploadProgress({pct: 100, label: 'Saving Want List bounty...'});
      if (toastId) dismissToast(toastId);

      await tradeService.createBounty({
        userId,
        provider,
        lookingFor,
        lookingForMediaUrl,
        lookingForMediaType: lookingForMediaUrl ? lookingMediaType : null,
        offeringSummary,
        offeringTrackId: null,
        offeringMediaUrl,
        offeringMediaType: offeringMediaUrl ? offeringMediaType : null,
        offeringTitle: offeringTitle.trim() || null,
        offeringFullMediaUrl,
        offeringFullCloudinaryPublicId,
        offeringFullDurationSeconds: offeringFullDuration,
        genre: bountyGenre,
      });

      setLookingFor('');
      setOfferingSummary('');
      resetBountyMedia();
      setShowBountyForm(false);
      showSuccess('Posted to Want List');
      await loadTrades(true);
    } catch (err) {
      if (toastId) dismissToast(toastId);
      showError('Could not post bounty', err);
    } finally {
      bountySubmittingRef.current = false;
      setPostingBounty(false);
      setBountyUploadProgress(null);
    }
  };

  const handleDeleteBounty = async (bountyId: string) => {
    setBusyId(bountyId);
    try {
      await tradeService.deleteBounty(bountyId);
      setBounties((prev) => prev.filter((b) => b.id !== bountyId));
      showSuccess('Bounty removed');
    } catch (err) {
      showError('Could not remove bounty', err);
    } finally {
      setBusyId(null);
    }
  };

  const handleOfferBountyTrade = (bounty: TradeBountyRecord) => {
    if (!userId || !provider) {
      onOpenSignIn('Sign in to offer a trade.');
      return;
    }
    if (isTimedOut && !isOwnerActor) {
      showError('Timed out', 'You are currently muted.');
      return;
    }
    const targetTitle =
      bounty.offeringTrack?.title ??
      bounty.offering_title ??
      `Want List: ${bounty.looking_for}`;
    const targetUrl =
      bounty.offeringTrack?.audio_url ??
      bounty.offering_media_url ??
      bounty.looking_for_media_url ??
      '';
    const targetMediaType =
      bounty.offeringTrack?.media_type ?? bounty.offering_media_type ?? 'audio';

    setBountyOfferTarget({
      bountyId: bounty.id,
      track: {
        id: bounty.offeringTrack?.id ?? '',
        user_id: bounty.user_id,
        provider: bounty.provider,
        title: targetTitle,
        description: `Want List: ${bounty.looking_for}`,
        genre: bounty.genre || UNDETERMINED_GENRE,
        audio_url: targetUrl,
        cloudinary_public_id: '',
        duration_seconds: null,
        file_size_bytes: null,
        media_type: targetMediaType,
        is_hidden: false,
        created_at: bounty.created_at,
        profile: bounty.profile ? {...bounty.profile, bio: null} : null,
        reactions: [],
        comments: [],
      },
    });
  };

  if (selectedRoom) {
    return (
      <TradeDuelArena
        room={selectedRoom}
        userId={userId}
        provider={provider}
        isOwnerActor={isOwnerActor}
        isTimedOut={isTimedOut}
        onBack={() => {
          setActiveRoomId(null);
          void loadTrades(true);
        }}
        onNavigateToProfile={onNavigateToProfile}
        onRoomUpdated={(updated) => {
          setRooms((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
          setPublicTrades((prev) =>
            prev.map((r) => (r.id === updated.id ? updated : r)),
          );
        }}
        onTradeCompleted={onTradeCompleted}
      />
    );
  }

  const renderTradeCard = (
    room: TradeRoomWithDetails,
    isOtherTrade = false,
    isHistory = false,
  ) => {
    const amRequester = Boolean(
      userId &&
        provider &&
        room.requester_id === userId &&
        room.requester_provider === provider,
    );
    const partner = amRequester ? room.ownerProfile : room.requesterProfile;
    const stage = resolveTradeRoomStage(room);
    const hasOngoingDispute = isRoomDisputed(room);
    const isConfirmingDelete = confirmDeleteHistoryId === room.id;
    const isDeleting = busyId === room.id;
    const demoTitle =
      room.targetTrack?.title ??
      room.targetBounty?.offering_title ??
      room.targetBounty?.looking_for ??
      'Demo';

    const customRoomName = room.room_name?.trim() || null;
    const partnerLastSeenAt = isOtherTrade
      ? null
      : amRequester
        ? room.owner_last_seen_at ?? null
        : room.requester_last_seen_at ?? null;
    const isPartnerOnline = Boolean(
      partnerLastSeenAt &&
        room.status === 'active' &&
        Date.now() - new Date(partnerLastSeenAt).getTime() < 2 * 60 * 1000,
    );

    return (
      <motion.article
        key={room.id}
        whileHover={prefersReducedMotion ? undefined : {y: -1}}
        transition={{duration: 0.16}}
        className={`aftloz-card flex flex-col justify-between gap-4 rounded-2xl border p-4 transition-colors sm:flex-row sm:items-center sm:p-5 ${
          hasOngoingDispute
            ? 'border-[#B87A70]/45 bg-[#B87A70]/[0.04] hover:border-[#B87A70]/65'
            : 'border-zinc-200/80 hover:border-zinc-300 dark:border-white/[0.08] dark:hover:border-white/[0.14]'
        }`}
      >
        <div className="flex min-w-0 items-center gap-3">
          <UserAvatar
            username={partner?.username}
            avatarUrl={partner?.avatar_url}
            isOwner={partner?.is_owner === true}
            size="md"
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="truncate text-sm font-extrabold text-zinc-900 dark:text-white">
                {customRoomName
                  ? customRoomName
                  : isOtherTrade
                    ? `${getDisplayName(room.requesterProfile)} ↔ ${getDisplayName(room.ownerProfile)}`
                    : getDisplayName(partner)}
              </span>
              {customRoomName ? (
                <span className="truncate text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                  ({isOtherTrade
                    ? `${getDisplayName(room.requesterProfile)} ↔ ${getDisplayName(room.ownerProfile)}`
                    : getDisplayName(partner)})
                </span>
              ) : null}
              <span
                className={`rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                  stage === 'revealed' || room.status === 'completed'
                    ? 'border-[#8BA695]/40 bg-[#8BA695]/12 text-[#5F7C6A] dark:text-[#A9C2B2]'
                    : stage === 'cancelled' || room.status === 'cancelled'
                      ? 'border-[#B87A70]/40 bg-[#B87A70]/12 text-[#B87A70] dark:text-[#D19E95]'
                      : stage === 'verify'
                        ? 'border-[#C9B086]/40 bg-[#C9B086]/12 text-[#7A613E] dark:text-[#DFCFAF]'
                        : 'aftloz-accent-soft'
                }`}
              >
                {stage === 'revealed' || room.status === 'completed'
                  ? room.is_free_offer
                    ? 'Free Offer Unlocked'
                    : 'Full Tracks Unlocked'
                  : stage === 'cancelled' || room.status === 'cancelled'
                    ? 'Ended'
                    : stage === 'verify'
                      ? 'Step 3 · Verify Vault'
                      : stage === 'vault'
                        ? 'Step 2 · Upload Full Tracks'
                        : 'Step 1 · Sampling'}
              </span>
              {hasOngoingDispute ? (
                <span className="inline-flex items-center gap-1 rounded-md border border-[#B87A70]/50 bg-[#B87A70]/12 px-2 py-0.5 text-[10px] font-bold uppercase text-[#B87A70] dark:text-[#D19E95]">
                  <AlertTriangle className="h-2.5 w-2.5" />
                  <span>Dispute</span>
                </span>
              ) : null}
            </div>
            <p className="mt-0.5 truncate text-xs text-zinc-600 dark:text-zinc-300">
              Demo: <span className="font-bold">{demoTitle}</span>
            </p>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 font-mono text-[11px] text-zinc-400">
              <span>Opened {formatRelativeTime(room.created_at)}</span>
              {room.status === 'active' && partnerLastSeenAt ? (
                <span
                  className={
                    isPartnerOnline
                      ? 'font-semibold text-[#5F7C6A] dark:text-[#A9C2B2]'
                      : 'text-zinc-400'
                  }
                >
                  {isPartnerOnline
                    ? '● In room'
                    : `Last in room ${formatRelativeTime(partnerLastSeenAt)}`}
                </span>
              ) : null}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
          {isHistory ? (
            isConfirmingDelete ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => void handleDeleteHistoryRoom(room)}
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-[#B87A70]/40 bg-[#B87A70]/15 px-3 text-xs font-bold text-[#8C5249] transition-colors hover:bg-[#B87A70]/25 disabled:opacity-50 dark:text-[#D19E95]"
                >
                  {isDeleting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" />
                  )}
                  <span>Remove</span>
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => setConfirmDeleteHistoryId(null)}
                  className="min-h-[40px] rounded-xl border border-zinc-200 px-3 text-xs font-semibold text-zinc-600 hover:bg-zinc-100 dark:border-white/[0.08] dark:text-zinc-300 dark:hover:bg-white/[0.06]"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDeleteHistoryId(room.id)}
                aria-label="Remove from history"
                title="Remove from your history"
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-zinc-200/80 text-zinc-400 transition-colors hover:border-[#B87A70]/40 hover:bg-[#B87A70]/10 hover:text-[#B87A70] dark:border-white/[0.08] dark:hover:text-[#D19E95]"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )
          ) : null}

          <motion.button
            type="button"
            whileTap={prefersReducedMotion ? undefined : {scale: 0.96}}
            onClick={() => void handleOpenRoomById(room.id)}
            className="aftloz-accent-bg inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-xl px-4 text-xs font-extrabold shadow-sm hover:brightness-110"
          >
            <ArrowLeftRight className="h-4 w-4" />
            <span>
              {isOtherTrade
                ? 'View Trade'
                : room.status === 'active'
                  ? 'Open Trade'
                  : 'View & Download'}
            </span>
          </motion.button>
        </div>
      </motion.article>
    );
  };

  return (
    <section
      aria-label="Trades"
      className={embedded ? 'space-y-4' : 'mx-auto max-w-5xl space-y-5'}
    >
      {!embedded ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-zinc-900 dark:text-white">
            Trades &amp; Want List
          </h1>
          <span className="font-mono text-xs font-semibold tabular-nums text-zinc-500 dark:text-zinc-400">
            Completed:{' '}
            <strong className="text-zinc-900 dark:text-white">{resolvedCompletedCount}</strong>
          </span>
        </div>
      ) : null}

      <div
        role="tablist"
        aria-label="Trade categories"
        className="flex items-center gap-5 overflow-x-auto border-b border-zinc-200/80 dark:border-white/[0.07]"
      >
        {(
          [
            {
              id: 'trades' as const,
              label: 'Active',
              count: activeTrades.length,
              highlight: activeTrades.length > 0,
            },
            {
              id: 'bounties' as const,
              label: 'Want List',
              count: bounties.length,
              highlight: false,
            },
            {
              id: 'requests' as const,
              label: 'Requests',
              count: incomingOffers.length + sentOffers.length,
              highlight: incomingOffers.length > 0,
            },
            {
              id: 'history' as const,
              label: 'History',
              count: finishedTrades.length,
              highlight: false,
            },
          ] as const
        ).map((tab) => {
          const selected = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setSubTab(tab.id)}
              className={`relative inline-flex min-h-[42px] shrink-0 items-center gap-1.5 whitespace-nowrap pb-2.5 pt-1 text-sm font-semibold transition-colors ${
                selected
                  ? 'text-zinc-900 dark:text-white'
                  : 'text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              <span>{tab.label}</span>
              {tab.count > 0 ? (
                <span
                  className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                    tab.highlight
                      ? 'bg-[#C9B086]/15 text-[#7A613E] dark:text-[#C9B086]'
                      : 'bg-zinc-200/70 text-zinc-600 dark:bg-white/[0.07] dark:text-zinc-400'
                  }`}
                >
                  {tab.count}
                </span>
              ) : null}
              {selected ? (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[var(--aftloz-accent)]"
                />
              ) : null}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="aftloz-shimmer h-28 rounded-2xl border border-zinc-200/80 dark:border-white/[0.07]"
            />
          ))}
        </div>
      ) : subTab === 'trades' ? (
        <div className="space-y-4">
          {disputedActiveTrades.length > 0 ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#B87A70]/45 bg-[#B87A70]/[0.07] px-4 py-3"
            >
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#B87A70]/15 text-[#B87A70] dark:text-[#D19E95]">
                  <AlertTriangle className="h-4 w-4" />
                </span>
                <div>
                  <p className="font-display text-xs font-extrabold uppercase tracking-wider text-[#8C5249] dark:text-[#D19E95]">
                    Ongoing Dispute ({disputedActiveTrades.length})
                  </p>
                  <p className="text-[11px] text-zinc-700 dark:text-zinc-200">
                    A trade in Verify Vault is paused for Owner review. Downloads remain locked.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleOpenRoomById(disputedActiveTrades[0].id)}
                className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-lg bg-[#B87A70] px-3.5 text-xs font-bold text-white hover:brightness-110"
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>Open Disputed Trade</span>
              </button>
            </div>
          ) : null}

          {userId && provider && activeTrades.length > 0 ? (
            <div className="space-y-3">
              <h2 className="font-display text-xs font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Your Active Trades
              </h2>
              {activeTrades.map((room) => renderTradeCard(room, false))}
            </div>
          ) : null}

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xs font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Recent Community Trades
              </h2>
              {!userId ? (
                <button
                  type="button"
                  onClick={() =>
                    onOpenSignIn('Sign in to start trading tracks with creators.')
                  }
                  className="text-xs font-bold text-[var(--aftloz-accent)] hover:underline"
                >
                  Sign in to trade
                </button>
              ) : null}
            </div>

            {otherActiveTrades.length === 0 && activeTrades.length === 0 ? (
              <div className="py-10 text-center">
                <p className="text-sm font-semibold text-zinc-900 dark:text-white">
                  No active trades right now
                </p>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                  Hit Trade on any demo or Want List post to start a swap.
                </p>
              </div>
            ) : otherActiveTrades.length === 0 ? null : (
              <div className="space-y-3">
                {otherActiveTrades.map((room) => renderTradeCard(room, true))}
              </div>
            )}
          </div>
        </div>
      ) : subTab === 'bounties' ? (
        <div className="space-y-4">
          <div className="aftloz-card flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200/80 p-4 dark:border-white/[0.08]">
            <div>
              <h2 className="font-display text-sm font-extrabold text-zinc-900 dark:text-white">
                Trade Want List
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Post what sound or stem you&apos;re looking for and optionally attach a
                snippet of what you&apos;ll swap.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                if (!userId || !provider) {
                  onOpenSignIn('Sign in to post a Want List request.');
                  return;
                }
                if (isTimedOut && !isOwnerActor) {
                  showError('Timed out', 'You are currently muted.');
                  return;
                }
                setShowBountyForm(true);
              }}
              className="aftloz-accent-bg inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-extrabold hover:brightness-110"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Post Bounty</span>
            </button>
          </div>

          {bounties.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm font-semibold text-zinc-900 dark:text-white">
                Want List is empty
              </p>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                Post the first sound bounty to kick off swaps.
              </p>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {bounties.map((bounty) => {
                const isOwn = Boolean(
                  userId &&
                    provider &&
                    bounty.user_id === userId &&
                    bounty.provider === provider,
                );
                const canDelete = isOwn || isOwnerActor;
                const offerPreviewUrl =
                  bounty.offering_media_url ?? bounty.offeringTrack?.audio_url ?? null;
                const offerPreviewType =
                  bounty.offering_media_type ??
                  bounty.offeringTrack?.media_type ??
                  'audio';

                return (
                  <article
                    key={bounty.id}
                    className="aftloz-card flex flex-col justify-between gap-3 rounded-2xl border border-zinc-200/80 p-4 dark:border-white/[0.08]"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            bounty.profile?.username &&
                            onNavigateToProfile(bounty.profile.username)
                          }
                          className="flex min-w-0 items-center gap-2.5 text-left hover:opacity-85"
                        >
                          <UserAvatar
                            username={bounty.profile?.username}
                            avatarUrl={bounty.profile?.avatar_url}
                            isOwner={bounty.profile?.is_owner === true}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <p className="truncate text-xs font-extrabold text-zinc-900 dark:text-white">
                              {getDisplayName(bounty.profile)}
                            </p>
                            <p className="font-mono text-[10px] text-zinc-500">
                              {formatRelativeTime(bounty.created_at)}
                            </p>
                          </div>
                        </button>

                        <div className="flex items-center gap-1.5">
                          <span className="rounded-md border border-zinc-200/80 bg-zinc-50 px-2 py-0.5 text-[10px] font-bold text-zinc-600 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-300">
                            {bounty.genre}
                          </span>
                          {canDelete ? (
                            <button
                              type="button"
                              disabled={busyId === bounty.id}
                              onClick={() => void handleDeleteBounty(bounty.id)}
                              aria-label="Remove bounty"
                              className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 hover:bg-red-500/12 hover:text-red-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          ) : null}
                        </div>
                      </div>

                      <div className="mt-3 space-y-2.5 border-t border-zinc-200/70 pt-3 dark:border-white/[0.06]">
                        <div>
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#7A613E] dark:text-[#DFCFAF]">
                            Looking For
                          </span>
                          <p className="text-xs font-bold text-zinc-900 dark:text-white">
                            {bounty.looking_for}
                          </p>
                          {bounty.looking_for_media_url ? (
                            <div className="mt-2">
                              {bounty.looking_for_media_type === 'video' ? (
                                <VideoSnippetPlayer
                                  trackId={`bounty-look-${bounty.id}`}
                                  videoUrl={bounty.looking_for_media_url}
                                  initialDurationSeconds={null}
                                  title={bounty.looking_for}
                                />
                              ) : (
                                <WaveformPlayer
                                  trackId={`bounty-look-${bounty.id}`}
                                  audioUrl={bounty.looking_for_media_url}
                                  initialDurationSeconds={null}
                                  trackTitle={bounty.looking_for}
                                />
                              )}
                            </div>
                          ) : null}
                        </div>

                        <div className="border-t border-zinc-200/70 pt-2.5 dark:border-white/[0.06]">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#5F7C6A] dark:text-[#A9C2B2]">
                            Offering in Return
                          </span>
                          <p className="text-xs text-zinc-700 dark:text-zinc-300">
                            {bounty.offering_summary}
                          </p>
                          {offerPreviewUrl ? (
                            <div className="mt-2">
                              {offerPreviewType === 'video' ? (
                                <VideoSnippetPlayer
                                  trackId={`bounty-off-${bounty.id}`}
                                  videoUrl={offerPreviewUrl}
                                  initialDurationSeconds={null}
                                  title={
                                    bounty.offering_title ?? bounty.offering_summary
                                  }
                                />
                              ) : (
                                <WaveformPlayer
                                  trackId={`bounty-off-${bounty.id}`}
                                  audioUrl={offerPreviewUrl}
                                  initialDurationSeconds={null}
                                  trackTitle={
                                    bounty.offering_title ?? bounty.offering_summary
                                  }
                                />
                              )}
                            </div>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    {!isOwn ? (
                      <button
                        type="button"
                        onClick={() => handleOfferBountyTrade(bounty)}
                        className="aftloz-accent-bg flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-extrabold hover:brightness-110"
                      >
                        <ArrowLeftRight className="h-3.5 w-3.5" />
                        <span>Offer Trade</span>
                      </button>
                    ) : null}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ) : !userId || !provider ? (
        <section className="mx-auto max-w-md py-12 text-center">
          <div className="aftloz-accent-soft mx-auto flex h-11 w-11 items-center justify-center rounded-xl border">
            <ArrowLeftRight className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 className="mt-4 font-display text-base font-bold text-zinc-900 dark:text-white">
            Sign in to view your trades
          </h2>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            Accept requests, swap 15–20s snippets, and unlock full-length tracks.
          </p>
          <button
            type="button"
            onClick={() => onOpenSignIn('Sign in to manage your trades.')}
            className="aftloz-accent-bg mt-4 inline-flex min-h-[40px] items-center gap-2 rounded-xl px-5 text-xs font-bold hover:brightness-105"
          >
            <LogIn className="h-4 w-4" />
            <span>Sign In</span>
          </button>
        </section>
      ) : subTab === 'history' ? (
        finishedTrades.length === 0 ? (
          <div className="py-10 text-center">
            <p className="text-sm font-semibold text-zinc-900 dark:text-white">
              No trade history yet
            </p>
            <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
              Completed and ended trades appear here.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {finishedTrades.map((room) => renderTradeCard(room, false, true))}
          </div>
        )
      ) : (
        (() => {
          const displayed = [...incomingOffers, ...sentOffers];
          if (displayed.length === 0) {
            return (
              <div className="py-10 text-center">
                <p className="text-sm font-semibold text-zinc-900 dark:text-white">
                  No trade requests yet
                </p>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                  Incoming and sent trade requests will appear here.
                </p>
              </div>
            );
          }

          return (
            <div className="space-y-3">
              {displayed.map((offer) => {
                const isIncoming =
                  offer.recipient_id === userId && offer.recipient_provider === provider;
                const otherProfile = isIncoming
                  ? offer.senderProfile
                  : offer.recipientProfile;
                const otherUsername = otherProfile?.username;
                const busy = busyId === offer.id;
                const hasAttachedMedia = Boolean(offer.offered_audio_url);
                const targetTitle =
                  offer.targetTrack?.title ??
                  offer.targetBounty?.offering_title ??
                  offer.targetBounty?.looking_for ??
                  'Demo';
                const targetMediaType =
                  offer.targetTrack?.media_type ??
                  offer.targetBounty?.offering_media_type ??
                  'audio';

                return (
                  <article
                    key={offer.id}
                    className="aftloz-card rounded-2xl border border-zinc-200/80 p-4 sm:p-5 dark:border-white/[0.06]"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => otherUsername && onNavigateToProfile(otherUsername)}
                        className="flex min-w-0 items-center gap-3 text-left hover:opacity-85"
                      >
                        <UserAvatar
                          username={otherUsername}
                          avatarUrl={otherProfile?.avatar_url}
                          isOwner={otherProfile?.is_owner === true}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <span className="truncate text-sm font-bold text-zinc-900 dark:text-white">
                            {isIncoming ? 'From ' : 'To '}
                            {getDisplayName(otherProfile)}
                          </span>
                          <p className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                            {formatRelativeTime(offer.created_at)}
                          </p>
                        </div>
                      </button>

                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded-md border px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide ${
                            offer.status === 'accepted'
                              ? 'border-[#8BA695]/45 bg-[#8BA695]/12 text-[#5F7C6A] dark:text-[#A9C2B2]'
                              : offer.status === 'declined'
                                ? 'border-[#B87A70]/45 bg-[#B87A70]/12 text-[#B87A70] dark:text-[#D19E95]'
                                : 'border-[#C9B086]/45 bg-[#C9B086]/12 text-[#7A613E] dark:text-[#DFCFAF]'
                          }`}
                        >
                          {offer.status}
                        </span>

                        {offer.status !== 'pending' || !isIncoming ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDeleteOffer(offer.id)}
                            aria-label="Delete trade request"
                            className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg text-zinc-400 hover:bg-[#B87A70]/12 hover:text-[#B87A70] disabled:opacity-40"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        ) : null}
                      </div>
                    </div>

                    <div className="mt-3.5 grid gap-3 sm:grid-cols-2">
                      <div className="rounded-xl border border-zinc-200/80 bg-zinc-50 p-3 dark:border-white/[0.06] dark:bg-[var(--aftloz-bg)]">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                          {hasAttachedMedia ? 'Initial Offer' : 'Trade Request'}
                        </p>
                        <div className="mt-0.5 flex items-center gap-1.5">
                          {hasAttachedMedia ? (
                            offer.offered_media_type === 'video' ? (
                              <FileVideo className="h-3.5 w-3.5 shrink-0 text-[#DFCFAF]" />
                            ) : (
                              <FileAudio className="aftloz-accent-text h-3.5 w-3.5 shrink-0" />
                            )
                          ) : (
                            <ArrowLeftRight className="aftloz-accent-text h-3.5 w-3.5 shrink-0" />
                          )}
                          {offer.offered_track_id && onJumpToTrack ? (
                            <button
                              type="button"
                              onClick={() =>
                                onJumpToTrack(
                                  offer.offered_track_id!,
                                  offer.offered_media_type === 'youtube_music'
                                    ? 'youtube'
                                    : offer.offered_media_type &&
                                        offer.offered_media_type !== 'link'
                                      ? offer.offered_media_type
                                      : undefined,
                                )
                              }
                              className="truncate text-left text-sm font-bold text-zinc-900 underline-offset-2 hover:text-[var(--aftloz-accent)] hover:underline dark:text-white"
                            >
                              {offer.offered_title}
                            </button>
                          ) : (
                            <p className="truncate text-sm font-bold text-zinc-900 dark:text-white">
                              {offer.offered_title}
                            </p>
                          )}
                        </div>

                        {hasAttachedMedia && isIncoming ? (
                          <div className="mt-2.5">
                            {offer.offered_media_type === 'video' ? (
                              <VideoSnippetPlayer
                                trackId={`offer-vid-${offer.id}`}
                                videoUrl={offer.offered_audio_url!}
                                initialDurationSeconds={null}
                                title={offer.offered_title}
                              />
                            ) : (
                              <WaveformPlayer
                                trackId={`offer-aud-${offer.id}`}
                                audioUrl={offer.offered_audio_url!}
                                initialDurationSeconds={null}
                                trackTitle={offer.offered_title}
                              />
                            )}
                          </div>
                        ) : (
                          <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
                            {hasAttachedMedia
                              ? 'Previewed inside the trade room.'
                              : 'Accept to open the trade room.'}
                          </p>
                        )}
                      </div>

                      <div className="rounded-xl border border-zinc-200/80 bg-zinc-50 p-3 dark:border-white/[0.06] dark:bg-[var(--aftloz-bg)]">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                          Requested Demo
                        </p>
                        <div className="mt-0.5 flex items-center gap-1.5">
                          {targetMediaType === 'video' ? (
                            <FileVideo className="h-3.5 w-3.5 shrink-0 text-[#DFCFAF]" />
                          ) : (
                            <FileAudio className="aftloz-accent-text h-3.5 w-3.5 shrink-0" />
                          )}
                          {(offer.target_track_id || offer.targetTrack?.id) &&
                          onJumpToTrack ? (
                            <button
                              type="button"
                              onClick={() =>
                                onJumpToTrack(
                                  offer.targetTrack?.id ?? offer.target_track_id!,
                                  targetMediaType,
                                )
                              }
                              className="truncate text-left text-sm font-bold text-zinc-900 underline-offset-2 hover:text-[var(--aftloz-accent)] hover:underline dark:text-white"
                            >
                              {targetTitle}
                            </button>
                          ) : (
                            <p className="truncate text-sm font-bold text-zinc-900 dark:text-white">
                              {targetTitle}
                            </p>
                          )}
                        </div>
                        <div className="mt-2.5 flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                          <Clock className="h-3.5 w-3.5 shrink-0 text-[#DFCFAF]" />
                          <span>
                            {offer.status === 'pending'
                              ? 'Flow: Sample → Vault → Verify → Unlocked.'
                              : 'Request declined.'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {isIncoming && offer.status === 'pending' ? (
                      <div className="mt-4 flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={busy || (isTimedOut && !isOwnerActor)}
                          onClick={() => void handleRespond(offer, 'accepted')}
                          className="flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#2E8B5F] px-4 text-xs font-extrabold text-white shadow-sm transition-all hover:bg-[#34C782] hover:text-[#09090B] disabled:cursor-not-allowed disabled:bg-zinc-200 disabled:text-zinc-500 disabled:shadow-none dark:bg-[#34C782] dark:text-[#09090B] dark:hover:brightness-105 dark:disabled:bg-zinc-800 dark:disabled:text-zinc-500"
                        >
                          <Check className="h-4 w-4" />
                          <span>Accept &amp; Open Trade</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleRespond(offer, 'declined')}
                          className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-4 text-xs font-bold text-zinc-700 hover:border-[#B87A70]/45 hover:bg-[#B87A70]/10 hover:text-[#B87A70] disabled:opacity-50 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-200"
                        >
                          <X className="h-4 w-4" />
                          <span>Decline</span>
                        </button>
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          );
        })()
      )}

      <AnimatePresence>
        {showBountyForm && userId && provider ? (
          <motion.div
            initial={{opacity: 0}}
            animate={{opacity: 1}}
            exit={{opacity: 0}}
            transition={{duration: 0.16}}
            role="dialog"
            aria-modal="true"
            aria-label="Post to Want List"
            onClick={() => {
              if (!postingBounty && !readingBountyMedia) setShowBountyForm(false);
            }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          >
            <motion.div
              initial={{opacity: 0, scale: 0.96, y: 12}}
              animate={{opacity: 1, scale: 1, y: 0}}
              exit={{opacity: 0, scale: 0.96, y: 10}}
              transition={{type: 'spring', stiffness: 400, damping: 32}}
              onClick={(e) => e.stopPropagation()}
              className="aftloz-card relative w-full max-w-2xl max-h-[90dvh] overflow-y-auto rounded-2xl border border-zinc-200/80 bg-white p-5 shadow-2xl sm:p-6 dark:border-white/[0.1] dark:bg-[var(--aftloz-surface)]"
            >
              <div className="mb-4 flex items-center justify-between gap-3 border-b border-zinc-200/70 pb-3 dark:border-white/[0.06]">
                <div className="flex items-center gap-2.5">
                  <span className="aftloz-accent-soft flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border">
                    <ListMusic className="h-4 w-4" />
                  </span>
                  <h2 className="font-display text-base font-extrabold text-zinc-900 dark:text-white">
                    Post to Want List
                  </h2>
                </div>
                <button
                  type="button"
                  disabled={postingBounty || readingBountyMedia}
                  onClick={() => setShowBountyForm(false)}
                  aria-label="Close bounty modal"
                  className="flex h-8 w-8 items-center justify-center rounded-xl text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-800 disabled:opacity-40 dark:hover:bg-white/[0.08] dark:hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {bountyCropAudioFile ? (
                <AudioTrimStudio
                  file={bountyCropAudioFile}
                  fallbackDuration={bountyCropAudioDur}
                  headingLabel="Select 15s – 20s Offering Snippet"
                  onCancel={() => {
                    bountyEpochRef.current += 1;
                    bountyFullUploadPromiseRef.current = null;
                    setBountyCropAudioFile(null);
                    setBountyCropAudioDur(null);
                    setOfferingSnippetFile(null);
                    setOfferingFullAsset(null);
                    if (offeringInputRef.current) offeringInputRef.current.value = '';
                  }}
                  onConfirmTrim={(trimmedFile, durSec, origName) => {
                    setBountyCropAudioFile(null);
                    setBountyCropAudioDur(null);
                    setOfferingSnippetFile(trimmedFile);
                    setOfferingSnippetDuration(durSec);
                    if (!offeringTitle.trim()) {
                      setOfferingTitle(buildAutoTitleFromFilename(origName));
                    }
                  }}
                />
              ) : bountyCropVideoFile ? (
                <VideoTrimStudio
                  file={bountyCropVideoFile}
                  fallbackDuration={bountyCropVideoDur}
                  headingLabel="Select 15s – 20s Offering Snippet"
                  onCancel={() => {
                    bountyEpochRef.current += 1;
                    bountyFullUploadPromiseRef.current = null;
                    setBountyCropVideoFile(null);
                    setBountyCropVideoDur(null);
                    setOfferingFullAsset(null);
                    setOfferingVideoTrimmedAsset(null);
                    if (offeringInputRef.current) offeringInputRef.current.value = '';
                  }}
                  onConfirmTrim={({
                    fullUrl,
                    trimmedUrl,
                    publicId,
                    bytes,
                    durationSeconds,
                    originalFilename,
                  }) => {
                    setBountyCropVideoFile(null);
                    setBountyCropVideoDur(null);
                    setOfferingSnippetDuration(durationSeconds);
                    setOfferingFullAsset({
                      secure_url: fullUrl,
                      public_id: publicId,
                      bytes,
                      duration: offeringFullDuration ?? undefined,
                    });
                    setOfferingVideoTrimmedAsset({
                      secure_url: trimmedUrl,
                      public_id: publicId,
                      bytes,
                      duration: durationSeconds,
                    });
                    if (!offeringTitle.trim()) {
                      setOfferingTitle(buildAutoTitleFromFilename(originalFilename));
                    }
                  }}
                />
              ) : (
                <form onSubmit={handleCreateBounty} className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2 rounded-xl border border-zinc-200/80 bg-zinc-50 p-3 dark:border-white/[0.06] dark:bg-[var(--aftloz-bg)]">
                      <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#7A613E] dark:text-[#DFCFAF]">
                        Looking For
                      </label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={160}
                        value={lookingFor}
                        onChange={(e) => setLookingFor(e.target.value)}
                        placeholder="Describe the sound, stem, or pack you need"
                        className="min-h-[40px] w-full rounded-xl border border-zinc-200/80 bg-white px-3 text-xs text-zinc-900 focus:border-[var(--aftloz-accent)] focus:outline-none dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)] dark:text-white"
                      />

                      <input
                        ref={lookingInputRef}
                        id="bounty-looking-media"
                        type="file"
                        accept="audio/*,video/*,.mp3,.m4a,.wav,.aac,.ogg,.flac,.opus,.mp4,.mov,.webm,.m4v"
                        onChange={(e) => void handleLookingFileChange(e)}
                        disabled={postingBounty}
                        className="sr-only"
                      />
                      <div className="flex items-center gap-2">
                        <label
                          htmlFor="bounty-looking-media"
                          className="flex min-h-[34px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-dashed border-zinc-300 bg-white px-2.5 text-[11px] font-bold text-zinc-700 hover:border-[var(--aftloz-accent)] dark:border-white/[0.12] dark:bg-[var(--aftloz-surface)] dark:text-zinc-300"
                        >
                          <UploadCloud className="h-3.5 w-3.5 text-[#DFCFAF]" />
                          <span className="truncate">
                            {lookingFile
                              ? `${lookingFile.name} (${formatFileSize(lookingFile.size)})`
                              : 'Optional Reference Clip (<=60s)'}
                          </span>
                        </label>
                        {lookingFile ? (
                          <button
                            type="button"
                            onClick={() => {
                              setLookingFile(null);
                              if (lookingInputRef.current) lookingInputRef.current.value = '';
                            }}
                            className="flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-zinc-200 text-zinc-400 hover:text-red-400 dark:border-white/[0.08]"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                      </div>
                    </div>

                    <div className="space-y-2 rounded-xl border border-zinc-200/80 bg-zinc-50 p-3 dark:border-white/[0.06] dark:bg-[var(--aftloz-bg)]">
                      <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#5F7C6A] dark:text-[#A9C2B2]">
                        Offering in Return
                      </label>
                      <input
                        type="text"
                        maxLength={100}
                        value={offeringTitle}
                        onChange={(e) => setOfferingTitle(e.target.value)}
                        placeholder="Optional track or offer title"
                        className="min-h-[38px] w-full rounded-xl border border-zinc-200/80 bg-white px-3 text-xs text-zinc-900 focus:border-[var(--aftloz-accent)] focus:outline-none dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)] dark:text-white"
                      />
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={160}
                        value={offeringSummary}
                        onChange={(e) => setOfferingSummary(e.target.value)}
                        placeholder="Describe what you'll swap in return"
                        className="min-h-[40px] w-full rounded-xl border border-zinc-200/80 bg-white px-3 text-xs text-zinc-900 focus:border-[var(--aftloz-accent)] focus:outline-none dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)] dark:text-white"
                      />

                      <input
                        ref={offeringInputRef}
                        id="bounty-offering-media"
                        type="file"
                        accept="audio/*,video/*,.mp3,.m4a,.wav,.aac,.ogg,.flac,.opus,.mp4,.mov,.webm,.m4v"
                        onChange={(e) => void handleOfferingFileChange(e)}
                        disabled={postingBounty}
                        className="sr-only"
                      />
                      <div className="flex items-center gap-2">
                        <label
                          htmlFor="bounty-offering-media"
                          className="flex min-h-[34px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-dashed border-zinc-300 bg-white px-2.5 text-[11px] font-bold text-zinc-700 hover:border-[#8BA695]/60 dark:border-white/[0.12] dark:bg-[var(--aftloz-surface)] dark:text-zinc-300"
                        >
                          {offeringSnippetFile || offeringVideoTrimmedAsset ? (
                            <>
                              <Scissors className="h-3.5 w-3.5 text-[#A9C2B2]" />
                              <span className="truncate text-[#5F7C6A] dark:text-[#A9C2B2]">
                                {offeringTitle || 'Offering'} ·{' '}
                                {offeringSnippetDuration
                                  ? `${Math.round(offeringSnippetDuration)}s snippet`
                                  : '15–20s'}{' '}
                                + Vault
                              </span>
                            </>
                          ) : (
                            <>
                              <ShieldCheck className="h-3.5 w-3.5 text-[#A9C2B2]" />
                              <span className="truncate">
                                Optional Short Demo (&le;20s, or trim longer)
                              </span>
                            </>
                          )}
                        </label>
                        {offeringSnippetFile || offeringVideoTrimmedAsset ? (
                          <button
                            type="button"
                            onClick={() => {
                              bountyEpochRef.current += 1;
                              bountyFullUploadPromiseRef.current = null;
                              setOfferingSnippetFile(null);
                              setOfferingFullAsset(null);
                              setOfferingVideoTrimmedAsset(null);
                              setOfferingTitle('');
                              if (offeringInputRef.current) {
                                offeringInputRef.current.value = '';
                              }
                            }}
                            className="flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-zinc-200 text-zinc-400 hover:text-red-400 dark:border-white/[0.08]"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  {readingBountyMedia || bountyUploadProgress ? (
                    <div className="rounded-xl border border-[var(--aftloz-accent-border)] bg-[var(--aftloz-accent-soft)] p-3">
                      <div className="flex items-center justify-between text-xs font-semibold text-zinc-800 dark:text-zinc-100">
                        <span className="flex items-center gap-1.5">
                          <Loader2 className="aftloz-accent-text h-3.5 w-3.5 animate-spin" />
                          <span>
                            {bountyUploadProgress?.label ?? 'Inspecting attached audio/video...'}
                          </span>
                        </span>
                        {bountyUploadProgress ? (
                          <span className="font-mono text-[11px] tabular-nums">
                            {bountyUploadProgress.pct}%
                          </span>
                        ) : null}
                      </div>
                      {bountyUploadProgress ? (
                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-black/15 dark:bg-white/10">
                          <div
                            className="aftloz-accent-bg h-full transition-[width] duration-150"
                            style={{width: `${bountyUploadProgress.pct}%`}}
                          />
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  <div className="flex flex-wrap items-end justify-between gap-3 pt-1">
                    <div className="min-w-[200px] flex-1 sm:max-w-xs">
                      <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300">
                        Genre
                      </label>
                      <select
                        value={bountyGenre}
                        disabled={postingBounty}
                        onChange={(e) => setBountyGenre(e.target.value)}
                        className="mt-1 min-h-[40px] w-full rounded-xl border border-zinc-200/80 bg-zinc-50 px-3 text-xs text-zinc-900 focus:border-[var(--aftloz-accent)] focus:outline-none disabled:opacity-50 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-white"
                      >
                        <option value={UNDETERMINED_GENRE}>{UNDETERMINED_GENRE}</option>
                        {approvedGenres.map((g) => (
                          <option key={g} value={g}>
                            {g}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={postingBounty || readingBountyMedia}
                        onClick={() => setShowBountyForm(false)}
                        className="min-h-[40px] rounded-xl border border-zinc-200 px-4 text-xs font-bold text-zinc-600 hover:bg-zinc-100 disabled:opacity-50 dark:border-white/[0.08] dark:text-zinc-300 dark:hover:bg-white/[0.06]"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={postingBounty || readingBountyMedia}
                        className="aftloz-accent-bg inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl px-5 text-xs font-extrabold hover:brightness-110 disabled:opacity-50"
                      >
                        {postingBounty || readingBountyMedia ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Send className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {postingBounty
                            ? 'Uploading...'
                            : readingBountyMedia
                              ? 'Reading Media...'
                              : 'Post to Want List'}
                        </span>
                      </button>
                    </div>
                  </div>
                </form>
              )}
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {enterRoomPrompt ? (
          <motion.div
            initial={{opacity: 0}}
            animate={{opacity: 1}}
            exit={{opacity: 0}}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-labelledby="enter-trade-room-prompt-title"
          >
            <motion.div
              initial={{opacity: 0, scale: 0.96, y: 8}}
              animate={{opacity: 1, scale: 1, y: 0}}
              exit={{opacity: 0, scale: 0.97, y: 6}}
              className="aftloz-card w-full max-w-sm rounded-2xl border border-zinc-200/80 p-5 shadow-2xl dark:border-white/[0.1]"
            >
              <div className="flex items-center gap-2.5">
                <div className="aftloz-accent-soft flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border">
                  <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h2
                    id="enter-trade-room-prompt-title"
                    className="font-display text-base font-extrabold text-zinc-900 dark:text-white"
                  >
                    Enter trading room now?
                  </h2>
                  <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">
                    Trade opened with {enterRoomPrompt.partnerName}
                  </p>
                </div>
              </div>
              <div className="mt-4 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEnterRoomPrompt(null)}
                  className="min-h-[38px] rounded-xl border border-zinc-200/80 px-4 text-xs font-bold text-zinc-600 hover:bg-zinc-100 dark:border-white/[0.08] dark:text-zinc-300 dark:hover:bg-white/[0.06]"
                >
                  No, Stay Here
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const roomId = enterRoomPrompt.roomId;
                    setEnterRoomPrompt(null);
                    void handleOpenRoomById(roomId);
                  }}
                  className="aftloz-accent-bg inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-4 text-xs font-extrabold hover:brightness-110"
                >
                  <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Yes, Enter Room</span>
                </button>
              </div>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {userId && provider && bountyOfferTarget ? (
        <TradeOfferModal
          isOpen={Boolean(bountyOfferTarget)}
          targetTrack={bountyOfferTarget.track}
          targetBountyId={bountyOfferTarget.bountyId}
          userId={userId}
          provider={provider}
          isOwnerActor={isOwnerActor}
          isTimedOut={isTimedOut}
          onClose={() => setBountyOfferTarget(null)}
          onTradeSent={() => {
            void loadTrades(true);
          }}
        />
      ) : null}
    </section>
  );
}
