import {
  AlertTriangle,
  Ban,
  Bell,
  Check,
  CheckCheck,
  CheckSquare,
  Crown,
  FileAudio,
  FileVideo,
  Image as ImageIcon,
  Loader2,
  MapPin,
  Megaphone,
  MessageCircle,
  MessageSquarePlus,
  Pencil,
  Plus,
  ShieldCheck,
  Square,
  Tag,
  Trash2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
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
import {formatAudioTime, formatRelativeTime} from '../../lib/formatters';
import {getDisplayName} from '../../lib/profileDisplay';
import {authService} from '../../services/authService';
import {
  crewRequestSchema,
  genreNameSchema,
  isSafeHttpUrl,
  siteAnnouncementSchema,
} from '../../lib/validation';
import {announcementService} from '../../services/announcementService';
import {crewService, formatCrewEditFieldLabel} from '../../services/crewService';
import {genreService} from '../../services/genreService';
import {siteFeedbackService} from '../../services/siteFeedbackService';
import {tradeService} from '../../services/tradeService';
import {uploadService} from '../../services/uploadService';
import type {
  AnnouncementTone,
  AuthProviderType,
  CrewEditRequestRecord,
  CrewRequestRecord,
  CrewType,
  GenreRequestRecord,
  GenreSuggestionRecord,
  MediaType,
  NotificationRecord,
  Profile,
  SiteAnnouncement,
  SiteRequestRecord,
  SiteRequestStatus,
  TradeRoomWithDetails,
  ModerationDurationUnit,
} from '../../types/database';
import {ProviderBadge} from '../layout/ProviderBadge';
import {UserAvatar} from '../layout/UserAvatar';
import {RichMediaAttachment} from '../interactions/RichMediaAttachment';
import {VideoSnippetPlayer} from '../tradez/VideoSnippetPlayer';
import {WaveformPlayer} from '../tradez/WaveformPlayer';

type OwnerMainTab = 'crews' | 'genres' | 'disputes' | 'site_requests' | 'alerts';
type CrewFilterTab = 'pending' | 'approved' | 'rejected';
type GenreFilterTab = 'pending' | 'reviewed';
type SiteRequestFilterTab = 'pending' | 'reviewed' | 'resolved';

interface OwnerHubViewProps {
  userId: string | null;
  provider: AuthProviderType | null;
  profile: Profile | null;
  ownerAlerts: NotificationRecord[];
  onMarkAlertRead: (id: string) => Promise<void>;
  onMarkAllAlertsRead: () => Promise<void>;
  onDeleteAlert: (id: string) => Promise<void>;
  onDeleteAllAlerts: () => Promise<void>;
  onNavigateToProfile: (username: string) => void;
  onJumpToTrack: (trackId: string, mediaType?: MediaType) => void;
  onDataChanged?: () => void;
}

function formatCrewTypeLabel(crewType?: CrewType | null): string {
  if (crewType === 'bass') return 'Bass Crew';
  if (crewType === 'siren') return 'Siren Crew';
  return 'Bass / Siren Crew';
}

function getCrewTypeBadgeClass(crewType?: CrewType | null): string {
  if (crewType === 'bass') {
    return 'border-[#00F0FF]/40 bg-[#00F0FF]/10 text-cyan-700 dark:text-[#00F0FF]';
  }
  if (crewType === 'siren') {
    return 'border-[#FFB800]/45 bg-[#FFB800]/12 text-amber-700 dark:text-[#FFB800]';
  }
  return 'border-purple-500/40 bg-purple-500/12 text-purple-700 dark:text-purple-300';
}

export function OwnerHubView({
  userId,
  provider,
  profile,
  ownerAlerts,
  onMarkAlertRead,
  onMarkAllAlertsRead,
  onDeleteAlert,
  onDeleteAllAlerts,
  onNavigateToProfile,
  onJumpToTrack,
  onDataChanged,
}: OwnerHubViewProps) {
  const {showError, showSuccess} = useToast();
  const isOwner = profile?.is_owner === true;

  const [mainTab, setMainTab] = useState<OwnerMainTab>('crews');
  const [crewTab, setCrewTab] = useState<CrewFilterTab>('pending');
  const [genreTab, setGenreTab] = useState<GenreFilterTab>('pending');
  const [siteTab, setSiteTab] = useState<SiteRequestFilterTab>('pending');

  const [crewRequests, setCrewRequests] = useState<CrewRequestRecord[]>([]);
  const [crewEdits, setCrewEdits] = useState<CrewEditRequestRecord[]>([]);
  const [genreRequests, setGenreRequests] = useState<GenreRequestRecord[]>([]);
  const [genreSuggestions, setGenreSuggestions] = useState<GenreSuggestionRecord[]>([]);
  const [approvedGenres, setApprovedGenres] = useState<string[]>([]);
  const [newDirectGenre, setNewDirectGenre] = useState('');
  const [addingGenre, setAddingGenre] = useState(false);
  const [deletingGenreName, setDeletingGenreName] = useState<string | null>(null);
  const [siteRequests, setSiteRequests] = useState<SiteRequestRecord[]>([]);
  const [disputedRooms, setDisputedRooms] = useState<TradeRoomWithDetails[]>([]);
  const [activeAnnouncement, setActiveAnnouncement] = useState<SiteAnnouncement | null>(null);
  const [announcementMsg, setAnnouncementMsg] = useState('');
  const [announcementTone, setAnnouncementTone] = useState<AnnouncementTone>('gold');
  const [announcementBusy, setAnnouncementBusy] = useState(false);
  const [isOwnerComposing, setIsOwnerComposing] = useState(false);
  const [typingSignalEnabled, setTypingSignalEnabled] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('aftloz_owner_typing_signal') !== 'false';
    } catch {
      return true;
    }
  });
  const [loading, setLoading] = useState(true);
  const typingBroadcasterRef = useRef<ReturnType<
    typeof announcementService.createOwnerTypingBroadcaster
  > | null>(null);
  const typingIdleTimerRef = useRef<number | null>(null);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [flagRoomId, setFlagRoomId] = useState<string | null>(null);
  const [flagSide, setFlagSide] = useState<'owner' | 'requester'>('requester');
  const [flagPresetIdx, setFlagPresetIdx] = useState<number>(1);
  const [flagReason, setFlagReason] = useState('Verify Vault scam / fake file upload');
  const [selectedCrewIds, setSelectedCrewIds] = useState<Set<string>>(() => new Set());
  const [deletingIds, setDeletingIds] = useState(false);
  const [confirmDeleteAllCrewsTab, setConfirmDeleteAllCrewsTab] = useState<
    'approved' | 'rejected' | null
  >(null);
  const [confirmDeleteAllAlerts, setConfirmDeleteAllAlerts] = useState(false);

  const [createCrewOpen, setCreateCrewOpen] = useState(false);
  const [directCrewName, setDirectCrewName] = useState('');
  const [directCrewType, setDirectCrewType] = useState<CrewType>('both');
  const [directCrewLocation, setDirectCrewLocation] = useState('');
  const [directCrewDesc, setDirectCrewDesc] = useState('');
  const [directCrewLogoFile, setDirectCrewLogoFile] = useState<File | null>(null);
  const [directCrewLogoPreview, setDirectCrewLogoPreview] = useState<string | null>(null);
  const [creatingDirectCrew, setCreatingDirectCrew] = useState(false);
  const directCrewLogoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const broadcaster = announcementService.createOwnerTypingBroadcaster();
    typingBroadcasterRef.current = broadcaster;
    return () => {
      if (typingIdleTimerRef.current !== null) {
        window.clearTimeout(typingIdleTimerRef.current);
        typingIdleTimerRef.current = null;
      }
      broadcaster.destroy();
      typingBroadcasterRef.current = null;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (directCrewLogoPreview) {
        URL.revokeObjectURL(directCrewLogoPreview);
      }
    };
  }, [directCrewLogoPreview]);

  const loadAllOwnerData = useCallback(
    async (silent = false) => {
      if (!isOwner) {
        setLoading(false);
        return;
      }
      if (!silent) setLoading(true);
      try {
        const [crews, edits, gReqs, gSugs, sReqs, genresList, disputes, liveBanner] =
          await Promise.all([
            crewService.fetchCrewRequests(),
            crewService.fetchCrewEditRequests().catch(() => []),
            genreService.fetchGenreRequests().catch(() => []),
            genreService.fetchGenreSuggestions().catch(() => []),
            siteFeedbackService.fetchSiteRequests().catch(() => []),
            genreService.fetchApprovedGenres().catch(() => []),
            tradeService.fetchDisputedTradeRoomsForOwner().catch(() => []),
            announcementService.fetchActiveAnnouncement().catch(() => null),
          ]);
        setCrewRequests(crews);
        setCrewEdits(edits);
        setGenreRequests(gReqs);
        setGenreSuggestions(gSugs);
        setSiteRequests(sReqs);
        setApprovedGenres(genresList);
        setDisputedRooms(disputes);
        setActiveAnnouncement(liveBanner);
      } catch (err) {
        if (!silent) {
          showError('Could not load Owner Hub data', err);
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [isOwner, showError],
  );

  useEffect(() => {
    void loadAllOwnerData(false);
    const unsubCrews = crewService.subscribeToCrewRequests(() => {
      void loadAllOwnerData(true);
    });
    const unsubGenres = genreService.subscribeToGenresRealtime(() => {
      void loadAllOwnerData(true);
    });
    const unsubSite = siteFeedbackService.subscribeToSiteRequestsRealtime(() => {
      void loadAllOwnerData(true);
    });
    const unsubAnnouncements = announcementService.subscribeToAnnouncementRealtime(() => {
      void loadAllOwnerData(true);
    });
    return () => {
      unsubCrews();
      unsubGenres();
      unsubSite();
      unsubAnnouncements();
    };
  }, [loadAllOwnerData]);

  const approvedCrews = useMemo(
    () => crewRequests.filter((r) => r.status === 'approved'),
    [crewRequests],
  );
  const pendingCrews = useMemo(
    () => crewRequests.filter((r) => r.status === 'pending'),
    [crewRequests],
  );
  const rejectedCrews = useMemo(
    () => crewRequests.filter((r) => r.status === 'rejected'),
    [crewRequests],
  );
  const pendingCrewEdits = useMemo(
    () => crewEdits.filter((e) => e.status === 'pending'),
    [crewEdits],
  );
  const reviewedCrewEdits = useMemo(
    () =>
      crewEdits.filter((e) =>
        crewTab === 'approved'
          ? e.status === 'approved'
          : crewTab === 'rejected'
            ? e.status === 'rejected'
            : false,
      ),
    [crewEdits, crewTab],
  );

  const duplicateCrewNames = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of [...pendingCrews, ...approvedCrews]) {
      const normalized = r.crew_name.trim().toLowerCase();
      if (!normalized) continue;
      counts.set(normalized, (counts.get(normalized) ?? 0) + 1);
    }
    const dupes = new Set<string>();
    for (const [name, count] of counts.entries()) {
      if (count > 1) dupes.add(name);
    }
    return dupes;
  }, [pendingCrews, approvedCrews]);

  const activeManageCrews = useMemo(() => {
    if (crewTab === 'approved') return approvedCrews;
    if (crewTab === 'rejected') return rejectedCrews;
    return pendingCrews;
  }, [crewTab, approvedCrews, rejectedCrews, pendingCrews]);

  const selectedInActiveCrewTab = useMemo(() => {
    const activeSet = new Set(activeManageCrews.map((item) => item.id));
    return Array.from(selectedCrewIds).filter((id) => activeSet.has(id));
  }, [activeManageCrews, selectedCrewIds]);

  const pendingGenreRequests = useMemo(
    () => genreRequests.filter((g) => g.status === 'pending'),
    [genreRequests],
  );
  const reviewedGenreRequests = useMemo(
    () => genreRequests.filter((g) => g.status !== 'pending'),
    [genreRequests],
  );
  const pendingGenreSuggestions = useMemo(
    () => genreSuggestions.filter((s) => s.status === 'pending'),
    [genreSuggestions],
  );
  const reviewedGenreSuggestions = useMemo(
    () => genreSuggestions.filter((s) => s.status !== 'pending'),
    [genreSuggestions],
  );

  const crewPendingTotal = pendingCrews.length + pendingCrewEdits.length;
  const genrePendingTotal = pendingGenreRequests.length + pendingGenreSuggestions.length;
  const sitePendingTotal = useMemo(
    () => siteRequests.filter((s) => s.status === 'pending').length,
    [siteRequests],
  );
  const filteredSiteRequests = useMemo(
    () => siteRequests.filter((s) => s.status === siteTab),
    [siteRequests, siteTab],
  );
  const unreadAlertsCount = ownerAlerts.filter((a) => !a.is_read).length;

  if (!isOwner) {
    return (
      <section aria-label="Owner Hub" className="mx-auto max-w-3xl">
        <div className="rounded-2xl border border-[#FFB800]/35 bg-white p-8 text-center dark:bg-[var(--aftloz-surface)]">
          <Crown className="mx-auto h-9 w-9 text-[#FFB800]" aria-hidden="true" />
          <h1 className="mt-3 font-display text-xl font-extrabold text-zinc-900 dark:text-white">
            Owner access required
          </h1>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            This management hub is restricted to verified AFTLOZ owner accounts.
          </p>
        </div>
      </section>
    );
  }

  const handleReviewCrew = async (
    req: CrewRequestRecord,
    status: 'approved' | 'rejected',
  ) => {
    if (!userId || !provider || busyId) return;
    setBusyId(req.id);
    const prev = crewRequests;
    setCrewRequests((curr) =>
      curr.map((item) =>
        item.id === req.id
          ? {...item, status, reviewed_at: new Date().toISOString()}
          : item,
      ),
    );
    try {
      await crewService.reviewCrewRequest({
        requestId: req.id,
        status,
        reviewerId: userId,
        reviewerProvider: provider,
        requesterId: req.requester_id,
        requesterProvider: req.requester_provider,
        crewName: req.crew_name,
        crewLocation: req.crew_location,
      });
      onDataChanged?.();
      showSuccess(
        status === 'approved' ? 'Crew approved' : 'Crew declined',
        `"${req.crew_name}"`,
      );
    } catch (err) {
      setCrewRequests(prev);
      showError('Crew review failed', err);
    } finally {
      setBusyId(null);
    }
  };

  const handleReviewCrewEdit = async (
    editReq: CrewEditRequestRecord,
    status: 'approved' | 'rejected',
  ) => {
    if (!userId || !provider || busyId) return;
    setBusyId(editReq.id);
    const prev = crewEdits;
    setCrewEdits((curr) =>
      curr.map((item) =>
        item.id === editReq.id
          ? {...item, status, reviewed_at: new Date().toISOString()}
          : item,
      ),
    );
    try {
      await crewService.reviewCrewEditRequest({
        editRequest: editReq,
        status,
        reviewerId: userId,
        reviewerProvider: provider,
      });
      if (status === 'approved') {
        void loadAllOwnerData(true);
      }
      onDataChanged?.();
      showSuccess(
        status === 'approved' ? 'Crew edit applied' : 'Crew edit declined',
        `"${editReq.crew_name}"`,
      );
    } catch (err) {
      setCrewEdits(prev);
      showError('Edit review failed', err);
    } finally {
      setBusyId(null);
    }
  };

  const toggleSelectCrewId = (id: string) => {
    setSelectedCrewIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllCrews = () => {
    const ids = activeManageCrews.map((c) => c.id);
    const allSelected = ids.length > 0 && ids.every((id) => selectedCrewIds.has(id));
    setSelectedCrewIds((prev) => {
      const next = new Set(prev);
      if (allSelected) {
        for (const id of ids) next.delete(id);
      } else {
        for (const id of ids) next.add(id);
      }
      return next;
    });
  };

  const handleDeleteCrewIds = async (ids: string[], label: string) => {
    if (ids.length === 0 || deletingIds) return;
    setDeletingIds(true);
    const prev = crewRequests;
    const idSet = new Set(ids);
    setCrewRequests((curr) => curr.filter((item) => !idSet.has(item.id)));
    setSelectedCrewIds((curr) => {
      const next = new Set(curr);
      for (const id of ids) next.delete(id);
      return next;
    });
    setConfirmDeleteAllCrewsTab(null);
    try {
      await crewService.deleteCrewRequests(ids);
      onDataChanged?.();
      showSuccess('Deleted', label);
    } catch (err) {
      setCrewRequests(prev);
      showError('Delete failed', err);
    } finally {
      setDeletingIds(false);
    }
  };

  const handleDeleteCrewEdit = async (id: string) => {
    if (deletingIds) return;
    const prev = crewEdits;
    setCrewEdits((curr) => curr.filter((item) => item.id !== id));
    try {
      await crewService.deleteCrewEditRequests([id]);
      showSuccess('Edit request removed');
    } catch (err) {
      setCrewEdits(prev);
      showError('Remove failed', err);
    }
  };

  const handleReviewGenreRequest = async (
    req: GenreRequestRecord,
    status: 'approved' | 'rejected',
  ) => {
    if (!userId || !provider || busyId) return;
    setBusyId(req.id);
    const prev = genreRequests;
    setGenreRequests((curr) =>
      curr.map((item) =>
        item.id === req.id
          ? {...item, status, reviewed_at: new Date().toISOString()}
          : item,
      ),
    );
    try {
      await genreService.reviewGenreRequest({
        request: req,
        status,
        reviewerId: userId,
        reviewerProvider: provider,
      });
      onDataChanged?.();
      showSuccess(
        status === 'approved' ? 'Genre approved' : 'Genre declined',
        `"${req.requested_genre}"`,
      );
    } catch (err) {
      setGenreRequests(prev);
      showError('Genre review failed', err);
    } finally {
      setBusyId(null);
    }
  };

  const handleReviewGenreSuggestion = async (
    sug: GenreSuggestionRecord,
    status: 'approved' | 'rejected',
  ) => {
    if (!userId || !provider || busyId) return;
    setBusyId(sug.id);
    const prev = genreSuggestions;
    setGenreSuggestions((curr) =>
      curr.map((item) =>
        item.id === sug.id
          ? {...item, status, reviewed_at: new Date().toISOString()}
          : item,
      ),
    );
    try {
      await genreService.reviewGenreSuggestion({
        suggestion: sug,
        status,
        reviewerId: userId,
        reviewerProvider: provider,
      });
      onDataChanged?.();
      showSuccess(
        status === 'approved' ? 'Genre tag applied' : 'Suggestion declined',
        `"${sug.suggested_genre}"`,
      );
    } catch (err) {
      setGenreSuggestions(prev);
      showError('Suggestion review failed', err);
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteGenreRequest = async (id: string) => {
    const prev = genreRequests;
    setGenreRequests((curr) => curr.filter((g) => g.id !== id));
    try {
      await genreService.deleteGenreRequests([id]);
      showSuccess('Genre request deleted');
    } catch (err) {
      setGenreRequests(prev);
      showError('Delete failed', err);
    }
  };

  const handleDeleteGenreSuggestion = async (id: string) => {
    const prev = genreSuggestions;
    setGenreSuggestions((curr) => curr.filter((s) => s.id !== id));
    try {
      await genreService.deleteGenreSuggestions([id]);
      showSuccess('Genre suggestion deleted');
    } catch (err) {
      setGenreSuggestions(prev);
      showError('Delete failed', err);
    }
  };

  const handleAddDirectGenre = async (e: FormEvent) => {
    e.preventDefault();
    if (addingGenre) return;
    const parsed = genreNameSchema.safeParse(newDirectGenre);
    if (!parsed.success) {
      showError(
        'Check genre name',
        parsed.error.issues[0]?.message ?? 'Genre must be 2–40 characters.',
      );
      return;
    }

    setAddingGenre(true);
    try {
      const added = await genreService.addGenreDirect(parsed.data);
      setNewDirectGenre('');
      setApprovedGenres((prev) =>
        prev.some((g) => g.toLowerCase() === added.toLowerCase())
          ? prev
          : [...prev, added].sort((a, b) => a.localeCompare(b)),
      );
      onDataChanged?.();
      showSuccess('Genre added', `"${added}" is now live in filters.`);
    } catch (err) {
      showError('Could not add genre', err);
    } finally {
      setAddingGenre(false);
    }
  };

  const handleDeleteDirectGenre = async (genreName: string) => {
    if (deletingGenreName) return;
    setDeletingGenreName(genreName);
    const prev = approvedGenres;
    setApprovedGenres((curr) => curr.filter((g) => g !== genreName));
    try {
      await genreService.deleteGenreDirect(genreName);
      onDataChanged?.();
      showSuccess('Genre removed', `"${genreName}" was removed.`);
    } catch (err) {
      setApprovedGenres(prev);
      showError('Could not remove genre', err);
    } finally {
      setDeletingGenreName(null);
    }
  };

  const handleUpdateSiteRequestStatus = async (
    req: SiteRequestRecord,
    nextStatus: SiteRequestStatus,
  ) => {
    if (busyId) return;
    setBusyId(req.id);
    const prev = siteRequests;
    setSiteRequests((curr) =>
      curr.map((item) =>
        item.id === req.id ? {...item, status: nextStatus} : item,
      ),
    );
    try {
      await siteFeedbackService.updateSiteRequestStatus(req.id, nextStatus);
      onDataChanged?.();
      showSuccess('Status updated', `Marked ${nextStatus}.`);
    } catch (err) {
      setSiteRequests(prev);
      showError('Update failed', err);
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteSiteRequest = async (id: string) => {
    const prev = siteRequests;
    setSiteRequests((curr) => curr.filter((s) => s.id !== id));
    try {
      await siteFeedbackService.deleteSiteRequests([id]);
      onDataChanged?.();
      showSuccess('Site request removed');
    } catch (err) {
      setSiteRequests(prev);
      showError('Delete failed', err);
    }
  };

  const handleDirectCrewLogoChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const validation = uploadService.validateImageFile(file);
    if (!validation.valid) {
      showError('Invalid logo image', validation.error);
      if (directCrewLogoInputRef.current) directCrewLogoInputRef.current.value = '';
      return;
    }
    if (directCrewLogoPreview) {
      URL.revokeObjectURL(directCrewLogoPreview);
    }
    setDirectCrewLogoFile(file);
    setDirectCrewLogoPreview(URL.createObjectURL(file));
  };

  const handleCreateDirectCrew = async (e: FormEvent) => {
    e.preventDefault();
    if (!userId || !provider || creatingDirectCrew) return;

    const parsed = crewRequestSchema.safeParse({
      crewName: directCrewName,
      crewLocation: directCrewLocation,
      crewType: directCrewType,
      description: directCrewDesc,
    });
    if (!parsed.success) {
      showError(
        'Check crew details',
        parsed.error.issues[0]?.message ?? 'Enter a valid crew name and description.',
      );
      return;
    }
    if (!directCrewLogoFile) {
      showError('Logo required', 'Pick a crew logo image.');
      return;
    }

    setCreatingDirectCrew(true);
    try {
      await uploadService.ensureFreshAuthToken();
      await uploadService.verifyFileReadable(directCrewLogoFile);
      const signed = await uploadService.fetchSignedUploadPayload();
      const uploaded = await uploadService.uploadMediaToCloudinary(
        directCrewLogoFile,
        signed,
      );
      const created = await crewService.createCrewDirect({
        userId,
        provider,
        crewName: parsed.data.crewName,
        crewLocation: parsed.data.crewLocation,
        crewType: parsed.data.crewType,
        description: parsed.data.description,
        logoUrl: uploaded.secure_url,
        logoPublicId: uploaded.public_id,
      });

      setCrewRequests((prev) => [
        {
          ...created,
          requesterProfile: profile
            ? {
                id: profile.id,
                provider: profile.provider ?? provider,
                username: profile.username,
                display_name: profile.display_name,
                avatar_url: profile.avatar_url,
                is_owner: profile.is_owner,
              }
            : null,
        },
        ...prev,
      ]);

      setDirectCrewName('');
      setDirectCrewLocation('');
      setDirectCrewType('both');
      setDirectCrewDesc('');
      if (directCrewLogoPreview) URL.revokeObjectURL(directCrewLogoPreview);
      setDirectCrewLogoFile(null);
      setDirectCrewLogoPreview(null);
      if (directCrewLogoInputRef.current) directCrewLogoInputRef.current.value = '';
      setCreateCrewOpen(false);
      setCrewTab('approved');
      onDataChanged?.();
      showSuccess('Crew created', `"${created.crew_name}" is now live in Community Crews.`);
    } catch (err) {
      showError('Could not create crew', err);
    } finally {
      setCreatingDirectCrew(false);
    }
  };

  const emitTypingStatus = useCallback(
    (active: boolean) => {
      if (typingIdleTimerRef.current !== null) {
        window.clearTimeout(typingIdleTimerRef.current);
        typingIdleTimerRef.current = null;
      }
      const ownerLabel = profile ? getDisplayName(profile, 'Owner') : 'Owner';
      if (active && typingSignalEnabled) {
        setIsOwnerComposing(true);
        typingBroadcasterRef.current?.sendTyping(true, ownerLabel);
        typingIdleTimerRef.current = window.setTimeout(() => {
          setIsOwnerComposing(false);
          typingBroadcasterRef.current?.sendTyping(false, ownerLabel);
        }, 3200);
      } else {
        setIsOwnerComposing(false);
        typingBroadcasterRef.current?.sendTyping(false, ownerLabel);
      }
    },
    [profile, typingSignalEnabled],
  );

  const handleToggleTypingSignal = () => {
    setTypingSignalEnabled((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('aftloz_owner_typing_signal', String(next));
      } catch {
        // Ignore storage errors
      }
      if (!next) {
        if (typingIdleTimerRef.current !== null) {
          window.clearTimeout(typingIdleTimerRef.current);
          typingIdleTimerRef.current = null;
        }
        setIsOwnerComposing(false);
        typingBroadcasterRef.current?.sendTyping(
          false,
          profile ? getDisplayName(profile, 'Owner') : 'Owner',
        );
      } else if (announcementMsg.trim().length > 0) {
        const ownerLabel = profile ? getDisplayName(profile, 'Owner') : 'Owner';
        setIsOwnerComposing(true);
        typingBroadcasterRef.current?.sendTyping(true, ownerLabel);
      }
      return next;
    });
  };

  const handlePublishAnnouncement = async (e: FormEvent) => {
    e.preventDefault();
    if (!provider || announcementBusy) return;
    emitTypingStatus(false);
    const parsed = siteAnnouncementSchema.safeParse({
      message: announcementMsg,
      tone: announcementTone,
    });
    if (!parsed.success) {
      showError(
        'Check announcement',
        parsed.error.issues[0]?.message ?? 'Enter 2–320 characters.',
      );
      return;
    }

    setAnnouncementBusy(true);
    try {
      const created = await announcementService.publishAnnouncement({
        message: parsed.data.message,
        tone: parsed.data.tone,
        provider,
      });
      setActiveAnnouncement(created);
      setAnnouncementMsg('');
      showSuccess('Live announcement broadcasted', 'Visible site-wide immediately.');
    } catch (err) {
      showError('Could not broadcast announcement', err);
    } finally {
      setAnnouncementBusy(false);
    }
  };

  const handleClearAnnouncement = async () => {
    if (announcementBusy) return;
    emitTypingStatus(false);
    setAnnouncementBusy(true);
    try {
      await announcementService.clearAnnouncements();
      setActiveAnnouncement(null);
      showSuccess('Live announcement cleared');
    } catch (err) {
      showError('Could not clear announcement', err);
    } finally {
      setAnnouncementBusy(false);
    }
  };

  const BAN_PRESETS = [
    {label: '24 Hours', amount: 1, unit: 'days' as ModerationDurationUnit},
    {label: '7 Days', amount: 7, unit: 'days' as ModerationDurationUnit},
    {label: '30 Days', amount: 30, unit: 'days' as ModerationDurationUnit},
    {label: '1 Year', amount: 1, unit: 'years' as ModerationDurationUnit},
    {label: '10 Years', amount: 10, unit: 'years' as ModerationDurationUnit},
  ];

  const handleResolveDispute = async (
    room: TradeRoomWithDetails,
    action: 'cancel_refund' | 'clear_dispute' | 'flag_scammer',
    targetUserId?: string,
    targetProvider?: AuthProviderType,
  ) => {
    if (!userId || !provider || busyId) return;
    setBusyId(room.id);
    const prev = disputedRooms;
    setDisputedRooms((curr) => curr.filter((r) => r.id !== room.id));
    try {
      if (action === 'flag_scammer' && targetUserId && targetProvider) {
        const preset = BAN_PRESETS[flagPresetIdx] ?? BAN_PRESETS[1];
        await Promise.all([
          tradeService.ownerResolveTradeDispute({
            room,
            action: 'flag_scammer',
            actorId: userId,
            actorProvider: provider,
          }),
          authService.applyModerationAction({
            targetUserId,
            targetProvider,
            mode: 'temp_ban',
            amount: preset.amount,
            unit: preset.unit,
            reason: flagReason,
          }),
        ]);
        showSuccess('Scammer flagged, trade cancelled, and user banned');
      } else {
        await tradeService.ownerResolveTradeDispute({
          room,
          action: action === 'clear_dispute' ? 'clear_dispute' : 'cancel_refund',
          actorId: userId,
          actorProvider: provider,
        });
        showSuccess(
          action === 'clear_dispute'
            ? 'Dispute cleared & Verify Vault resumed'
            : 'Trade cancelled & locked',
        );
      }
      onDataChanged?.();
      setFlagRoomId(null);
    } catch (err) {
      setDisputedRooms(prev);
      showError('Could not resolve dispute', err);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section aria-label="Owner Hub" className="mx-auto max-w-5xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Crown className="h-5 w-5 text-amber-400" aria-hidden="true" />
            <h1 className="font-display text-2xl font-extrabold tracking-tight text-zinc-900 dark:text-white">
              Owner Hub
            </h1>
          </div>
          <p className="mt-0.5 text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Broadcast live site banners, resolve trade disputes, and manage crew, genre, &amp; site queues
          </p>
        </div>
      </div>

      {/* Live Site Announcement Broadcaster */}
      <div className="rounded-2xl border border-amber-500/35 bg-white p-4 sm:p-5 dark:bg-[var(--aftloz-surface)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Megaphone className="h-4 w-4 text-amber-400" aria-hidden="true" />
            <h2 className="font-display text-sm font-extrabold text-zinc-900 dark:text-white">
              Live Site Announcement
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              role="switch"
              aria-checked={typingSignalEnabled}
              onClick={handleToggleTypingSignal}
              className={`inline-flex min-h-[30px] items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-bold transition-colors ${
                typingSignalEnabled
                  ? 'border-[var(--aftloz-accent-border)] bg-[var(--aftloz-accent-soft)] text-[var(--aftloz-accent)]'
                  : 'border-zinc-200 bg-zinc-50 text-zinc-500 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-400'
              }`}
            >
              <span>Typing Signal: {typingSignalEnabled ? 'ON' : 'OFF'}</span>
            </button>

            {activeAnnouncement ? (
              <button
                type="button"
                disabled={announcementBusy}
                onClick={() => void handleClearAnnouncement()}
                className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-red-500/40 bg-red-500/10 px-2.5 text-[11px] font-bold text-red-400 hover:bg-red-500/20 disabled:opacity-50"
              >
                <X className="h-3.5 w-3.5" />
                <span>Clear Active Banner</span>
              </button>
            ) : (
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                No active banner
              </span>
            )}
          </div>
        </div>

        {activeAnnouncement ? (
          <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
            <span className="truncate font-semibold">
              Live ({activeAnnouncement.tone}): &ldquo;{activeAnnouncement.message}&rdquo;
            </span>
          </div>
        ) : null}

        <form onSubmit={handlePublishAnnouncement} className="mt-3 space-y-2.5">
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              maxLength={320}
              value={announcementMsg}
              onChange={(e) => {
                const next = e.target.value;
                setAnnouncementMsg(next);
                emitTypingStatus(next.trim().length > 0);
              }}
              onBlur={() => emitTypingStatus(false)}
              placeholder="Broadcast a live notice across every user's screen..."
              className="min-h-[40px] flex-1 rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-amber-400 focus:outline-none dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-white"
            />
            <button
              type="submit"
              disabled={announcementBusy || announcementMsg.trim().length < 2}
              className="aftloz-accent-bg inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-extrabold hover:brightness-110 disabled:opacity-50"
            >
              {announcementBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Megaphone className="h-3.5 w-3.5" />
              )}
              <span>Broadcast Live</span>
            </button>
          </div>

          {isOwnerComposing && typingSignalEnabled ? (
            <p className="font-mono text-[10px] font-semibold text-amber-600 dark:text-amber-300">
              Live signal ON: active users see &ldquo;Owner is typing an announcement...&rdquo;
            </p>
          ) : !typingSignalEnabled ? (
            <p className="font-mono text-[10px] text-zinc-500 dark:text-zinc-400">
              Typing signal OFF — drafting privately until you press Broadcast Live.
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
              Style:
            </span>
            {(
              [
                {id: 'gold', label: 'Gold Notice', cls: 'border-amber-500/50 bg-amber-500/15 text-amber-600 dark:text-amber-300'},
                {id: 'cyan', label: 'Info Cyan', cls: 'border-[#00F0FF]/50 bg-[#00F0FF]/15 text-cyan-700 dark:text-[#00F0FF]'},
                {id: 'rose', label: 'Urgent Red', cls: 'border-red-500/50 bg-red-500/15 text-red-600 dark:text-red-300'},
                {id: 'emerald', label: 'Green Update', cls: 'border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'},
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setAnnouncementTone(t.id)}
                className={`min-h-[28px] rounded-lg border px-2.5 text-[11px] font-bold transition-all ${
                  announcementTone === t.id
                    ? `${t.cls} ring-1 ring-current`
                    : 'border-zinc-200 bg-zinc-50 text-zinc-600 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-400'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </form>
      </div>

      {/* Top 5 Owner Hub Sub-Tabs */}
      <div
        role="tablist"
        aria-label="Owner management sections"
        className="grid grid-cols-2 gap-1.5 rounded-2xl border border-zinc-200/80 bg-zinc-100 p-1.5 sm:grid-cols-5 dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mainTab === 'crews'}
          onClick={() => setMainTab('crews')}
          className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-2.5 text-xs font-bold transition-colors sm:text-sm ${
            mainTab === 'crews'
              ? 'bg-white text-zinc-900 shadow-sm dark:border dark:border-[#FFB800]/55 dark:bg-[#090a0f] dark:text-[#FFB800]'
              : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
          }`}
        >
          <ShieldCheck className="h-4 w-4 shrink-0 text-[#FFB800]" aria-hidden="true" />
          <span className="truncate">Crew</span>
          {crewPendingTotal > 0 ? (
            <span className="rounded-md bg-[#FF4D5A] px-1.5 py-0.5 font-mono text-[10px] font-extrabold tabular-nums text-white">
              {crewPendingTotal}
            </span>
          ) : null}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={mainTab === 'genres'}
          onClick={() => setMainTab('genres')}
          className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-2.5 text-xs font-bold transition-colors sm:text-sm ${
            mainTab === 'genres'
              ? 'bg-white text-zinc-900 shadow-sm dark:border dark:border-[#00F0FF]/55 dark:bg-[#090a0f] dark:text-[#00F0FF]'
              : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
          }`}
        >
          <Tag className="h-4 w-4 shrink-0 text-[#00F0FF]" aria-hidden="true" />
          <span className="truncate">Genres</span>
          {genrePendingTotal > 0 ? (
            <span className="rounded-md bg-[#00F0FF] px-1.5 py-0.5 font-mono text-[10px] font-extrabold tabular-nums text-[#05080d]">
              {genrePendingTotal}
            </span>
          ) : null}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={mainTab === 'disputes'}
          onClick={() => setMainTab('disputes')}
          className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-2.5 text-xs font-bold transition-colors sm:text-sm ${
            mainTab === 'disputes'
              ? 'bg-white text-zinc-900 shadow-sm dark:border dark:border-red-500/55 dark:bg-[#090a0f] dark:text-red-300'
              : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
          }`}
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
          <span className="truncate">Disputes</span>
          {disputedRooms.length > 0 ? (
            <span className="rounded-md bg-red-500 px-1.5 py-0.5 font-mono text-[10px] font-extrabold tabular-nums text-white">
              {disputedRooms.length}
            </span>
          ) : null}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={mainTab === 'site_requests'}
          onClick={() => setMainTab('site_requests')}
          className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-2.5 text-xs font-bold transition-colors sm:text-sm ${
            mainTab === 'site_requests'
              ? 'bg-white text-zinc-900 shadow-sm dark:border dark:border-emerald-400/55 dark:bg-[#090a0f] dark:text-emerald-300'
              : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
          }`}
        >
          <MessageSquarePlus
            className="h-4 w-4 shrink-0 text-emerald-500 dark:text-emerald-300"
            aria-hidden="true"
          />
          <span className="truncate">Site Requests</span>
          {sitePendingTotal > 0 ? (
            <span className="rounded-md bg-emerald-500 px-1.5 py-0.5 font-mono text-[10px] font-extrabold tabular-nums text-white">
              {sitePendingTotal}
            </span>
          ) : null}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={mainTab === 'alerts'}
          onClick={() => setMainTab('alerts')}
          className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-2.5 text-xs font-bold transition-colors sm:text-sm ${
            mainTab === 'alerts'
              ? 'bg-white text-zinc-900 shadow-sm dark:border dark:border-[#FFB800]/55 dark:bg-[#090a0f] dark:text-[#FFB800]'
              : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
          }`}
        >
          <Bell className="h-4 w-4 shrink-0 text-[#FFB800]" aria-hidden="true" />
          <span className="truncate">Alerts</span>
          {unreadAlertsCount > 0 ? (
            <span className="rounded-md bg-[#FFB800] px-1.5 py-0.5 font-mono text-[10px] font-extrabold tabular-nums text-[#05080d]">
              {unreadAlertsCount}
            </span>
          ) : null}
        </button>
      </div>

      {/* Sub-tab 1: Crew Requests */}
      {mainTab === 'crews' ? (
        <div className="space-y-4">
          <div className="rounded-2xl border border-zinc-200/80 bg-white p-4 sm:p-5 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-sm font-extrabold text-zinc-900 dark:text-white">
                  Direct Crew Manager
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Launch an approved crew immediately without waiting in the review queue.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateCrewOpen((prev) => !prev)}
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-extrabold transition-colors ${
                  createCrewOpen
                    ? 'border border-zinc-200 bg-zinc-100 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200'
                    : 'aftloz-accent-bg hover:brightness-110'
                }`}
              >
                {createCrewOpen ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                <span>{createCrewOpen ? 'Close' : 'Create Crew'}</span>
              </button>
            </div>

            {createCrewOpen ? (
              <form onSubmit={handleCreateDirectCrew} className="mt-4 space-y-3 border-t border-zinc-200/80 pt-4 dark:border-white/[0.07]">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="owner-direct-crew-name"
                      className="block text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400"
                    >
                      Crew Name *
                    </label>
                    <input
                      id="owner-direct-crew-name"
                      type="text"
                      required
                      maxLength={80}
                      value={directCrewName}
                      onChange={(e) => setDirectCrewName(e.target.value)}
                      placeholder="e.g. Volcanic Bass Crew"
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs text-zinc-900 focus:border-[var(--aftloz-accent)] focus:outline-none dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-white"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="owner-direct-crew-location"
                      className="block text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400"
                    >
                      Location (Optional)
                    </label>
                    <input
                      id="owner-direct-crew-location"
                      type="text"
                      maxLength={80}
                      value={directCrewLocation}
                      onChange={(e) => setDirectCrewLocation(e.target.value)}
                      placeholder="City / Island / Discord"
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs text-zinc-900 focus:border-[var(--aftloz-accent)] focus:outline-none dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-white"
                    />
                  </div>
                </div>

                <div>
                  <span className="block text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    Crew Type *
                  </span>
                  <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                    {([
                      {id: 'bass', label: 'Bass'},
                      {id: 'siren', label: 'Siren'},
                      {id: 'both', label: 'Bass & Siren'},
                    ] as const).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setDirectCrewType(opt.id)}
                        className={`min-h-[38px] rounded-xl border px-2 text-xs font-bold transition-colors ${
                          directCrewType === opt.id
                            ? 'aftloz-accent-soft'
                            : 'border-zinc-200 bg-zinc-50 text-zinc-600 hover:border-zinc-300 dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-zinc-300'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="owner-direct-crew-desc"
                    className="block text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400"
                  >
                    Bio / Description
                  </label>
                  <textarea
                    id="owner-direct-crew-desc"
                    rows={2}
                    maxLength={500}
                    value={directCrewDesc}
                    onChange={(e) => setDirectCrewDesc(e.target.value)}
                    placeholder="What sound or crew vibe does this crew represent?"
                    className="mt-1 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-900 focus:border-[var(--aftloz-accent)] focus:outline-none dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-white"
                  />
                </div>

                <div>
                  <span className="block text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    Crew Logo *
                  </span>
                  <input
                    ref={directCrewLogoInputRef}
                    id="owner-direct-crew-logo"
                    type="file"
                    accept="image/*"
                    onChange={handleDirectCrewLogoChange}
                    className="sr-only"
                  />
                  <div className="mt-1.5 flex flex-wrap items-center gap-3">
                    {directCrewLogoPreview ? (
                      <img
                        src={directCrewLogoPreview}
                        alt="New crew logo preview"
                        className="h-14 w-14 rounded-xl border border-zinc-200 object-cover dark:border-zinc-700"
                      />
                    ) : (
                      <div className="flex h-14 w-14 items-center justify-center rounded-xl border border-dashed border-zinc-300 bg-zinc-50 text-zinc-400 dark:border-zinc-700 dark:bg-[var(--aftloz-bg)]">
                        <ImageIcon className="h-5 w-5" aria-hidden="true" />
                      </div>
                    )}
                    <label
                      htmlFor="owner-direct-crew-logo"
                      className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs font-bold text-zinc-700 hover:border-[var(--aftloz-accent)] dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-zinc-200"
                    >
                      <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{directCrewLogoFile ? 'Change Logo' : 'Upload Logo'}</span>
                    </label>
                    {directCrewLogoFile ? (
                      <span className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                        {directCrewLogoFile.name}
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="flex justify-end pt-1">
                  <button
                    type="submit"
                    disabled={creatingDirectCrew || !directCrewName.trim() || !directCrewLogoFile}
                    className="aftloz-accent-bg inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-4 text-xs font-extrabold hover:brightness-110 disabled:opacity-50"
                  >
                    {creatingDirectCrew ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Check className="h-4 w-4" />
                    )}
                    <span>{creatingDirectCrew ? 'Creating Crew...' : 'Create Approved Crew'}</span>
                  </button>
                </div>
              </form>
            ) : null}
          </div>

          <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-zinc-200 bg-zinc-100 p-1.5 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]">
            <button
              type="button"
              onClick={() => {
                setCrewTab('pending');
                setConfirmDeleteAllCrewsTab(null);
              }}
              className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-bold transition-colors ${
                crewTab === 'pending'
                  ? 'border border-[#FFB800]/55 bg-[#FFB800]/15 text-amber-800 dark:text-[#FFB800]'
                  : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
              }`}
            >
              <span>Pending</span>
              <span className="font-mono text-[11px] tabular-nums">({crewPendingTotal})</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setCrewTab('approved');
                setConfirmDeleteAllCrewsTab(null);
              }}
              className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-bold transition-colors ${
                crewTab === 'approved'
                  ? 'border border-emerald-500/55 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
              }`}
            >
              <span>Accepted</span>
              <span className="font-mono text-[11px] tabular-nums">
                ({approvedCrews.length})
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setCrewTab('rejected');
                setConfirmDeleteAllCrewsTab(null);
              }}
              className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-bold transition-colors ${
                crewTab === 'rejected'
                  ? 'border border-[#FF4D5A]/55 bg-[#FF4D5A]/15 text-[#FF4D5A]'
                  : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
              }`}
            >
              <span>Rejected</span>
              <span className="font-mono text-[11px] tabular-nums">
                ({rejectedCrews.length})
              </span>
            </button>
          </div>

          {loading ? (
            <div className="h-40 animate-pulse rounded-2xl border border-zinc-200 bg-white dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]" />
          ) : crewTab === 'pending' ? (
            crewPendingTotal === 0 ? (
              <div className="rounded-2xl border border-[#FFB800]/35 bg-white p-8 text-center dark:bg-[var(--aftloz-surface)]">
                <p className="font-display text-base font-bold text-zinc-900 dark:text-white">
                  No pending crew requests
                </p>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                  New applications and crew edit requests appear here for review.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {pendingCrewEdits.length > 0 ? (
                  <div className="space-y-3">
                    <p className="text-xs font-bold uppercase tracking-wider text-cyan-700 dark:text-[#00F0FF]">
                      Crew Edit Requests ({pendingCrewEdits.length})
                    </p>
                    {pendingCrewEdits.map((editReq) => {
                      const applicant = editReq.requesterProfile;
                      const busy = busyId === editReq.id;
                      const proposedLogoSrc = isSafeHttpUrl(editReq.proposed_logo_url)
                        ? editReq.proposed_logo_url!
                        : null;

                      return (
                        <article
                          key={editReq.id}
                          className="rounded-2xl border border-[#00F0FF]/45 bg-white p-5 dark:bg-[var(--aftloz-surface)]"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-4">
                            <div className="flex items-start gap-3.5">
                              {proposedLogoSrc ? (
                                <img
                                  src={proposedLogoSrc}
                                  alt={`Proposed logo for ${editReq.crew_name}`}
                                  className="h-16 w-16 shrink-0 rounded-xl border border-[#00F0FF]/50 object-cover"
                                />
                              ) : null}

                              <div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="inline-flex items-center gap-1 rounded-md border border-[#00F0FF]/55 bg-[#00F0FF]/15 px-2 py-0.5 text-[10px] font-extrabold uppercase text-cyan-800 dark:text-[#00F0FF]">
                                    <Pencil className="h-2.5 w-2.5" aria-hidden="true" />
                                    <span>Edit Request</span>
                                  </span>
                                  <h3 className="font-display text-lg font-extrabold text-zinc-900 dark:text-white">
                                    {editReq.crew_name}
                                  </h3>
                                  <span className="rounded-md border border-zinc-200 bg-zinc-100 px-2 py-0.5 text-[10px] font-bold text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                                    {formatCrewEditFieldLabel(editReq.edit_field)}
                                  </span>
                                </div>

                                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                                  Requested {formatRelativeTime(editReq.created_at)}
                                </p>

                                {applicant ? (
                                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        applicant.username &&
                                        onNavigateToProfile(applicant.username)
                                      }
                                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-700 hover:underline dark:text-[#00F0FF]"
                                    >
                                      <UserAvatar
                                        username={applicant.username}
                                        avatarUrl={applicant.avatar_url}
                                        size="xs"
                                      />
                                      <span>@{applicant.username ?? 'member'}</span>
                                    </button>
                                    <ProviderBadge provider={applicant.provider} compact />
                                  </div>
                                ) : null}
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void handleReviewCrewEdit(editReq, 'approved')
                                }
                                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-emerald-500 px-4 text-xs font-extrabold text-white hover:brightness-110 disabled:opacity-50"
                              >
                                {busy ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                  <Check className="h-4 w-4" />
                                )}
                                <span>Accept</span>
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void handleReviewCrewEdit(editReq, 'rejected')
                                }
                                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#FF4D5A]/50 bg-[#FF4D5A]/12 px-4 text-xs font-bold text-[#FF4D5A] hover:bg-[#FF4D5A]/20 disabled:opacity-50"
                              >
                                <X className="h-4 w-4" />
                                <span>Decline</span>
                              </button>
                            </div>
                          </div>

                          <div className="mt-3 space-y-2 rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-xs dark:border-zinc-800 dark:bg-[var(--aftloz-bg)]">
                            {editReq.edit_field !== 'crew_logo' ? (
                              <p className="text-zinc-800 dark:text-zinc-200">
                                <span className="font-bold text-zinc-500 dark:text-zinc-400">
                                  Proposed change:{' '}
                                </span>
                                {editReq.edit_field === 'crew_type'
                                  ? formatCrewTypeLabel(editReq.proposed_value as CrewType)
                                  : editReq.proposed_value}
                              </p>
                            ) : (
                              <p className="text-zinc-800 dark:text-zinc-200">
                                <span className="font-bold text-zinc-500 dark:text-zinc-400">
                                  Proposed change:{' '}
                                </span>
                                New logo image attached above
                              </p>
                            )}
                            <p className="text-zinc-700 dark:text-zinc-300">
                              <span className="font-bold text-zinc-500 dark:text-zinc-400">
                                Reason:{' '}
                              </span>
                              {editReq.reason_note}
                            </p>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                ) : null}

                {pendingCrews.length > 0 ? (
                  <div className="space-y-3">
                    {pendingCrewEdits.length > 0 ? (
                      <p className="text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-[#FFB800]">
                        New Crew Applications ({pendingCrews.length})
                      </p>
                    ) : null}
                    {pendingCrews.map((req) => {
                      const applicant = req.requesterProfile;
                      const logoSrc = isSafeHttpUrl(req.logo_url) ? req.logo_url! : null;
                      const busy = busyId === req.id;
                      const loc = req.crew_location?.trim() ?? '';

                      return (
                        <article
                          key={req.id}
                          className="rounded-2xl border border-[#FFB800]/45 bg-white p-5 dark:bg-[var(--aftloz-surface)]"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-4">
                            <div className="flex items-start gap-3.5">
                              {logoSrc ? (
                                <img
                                  src={logoSrc}
                                  alt={`${req.crew_name} logo`}
                                  className="h-16 w-16 shrink-0 rounded-xl border border-zinc-200 object-cover dark:border-zinc-700"
                                />
                              ) : null}
                              <div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <h3 className="font-display text-lg font-extrabold text-zinc-900 dark:text-white">
                                    {req.crew_name}
                                  </h3>
                                  <span
                                    className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${getCrewTypeBadgeClass(
                                      req.crew_type,
                                    )}`}
                                  >
                                    {formatCrewTypeLabel(req.crew_type)}
                                  </span>
                                  {duplicateCrewNames.has(req.crew_name.trim().toLowerCase()) ? (
                                    <span className="inline-flex items-center gap-1 rounded-md border border-[#FFB800]/60 bg-[#FFB800]/15 px-2 py-0.5 text-[10px] font-extrabold text-amber-800 dark:text-[#FFB800]">
                                      <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                                      <span>Duplicate Name</span>
                                    </span>
                                  ) : null}
                                </div>
                                <p className="mt-0.5 flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                                  {loc ? (
                                    <>
                                      <MapPin className="h-3.5 w-3.5 text-[#00F0FF]" />
                                      <span>{loc}</span>
                                      <span>·</span>
                                    </>
                                  ) : null}
                                  <span>{formatRelativeTime(req.created_at)}</span>
                                </p>
                                {applicant ? (
                                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        applicant.username &&
                                        onNavigateToProfile(applicant.username)
                                      }
                                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-700 hover:underline dark:text-[#00F0FF]"
                                    >
                                      <UserAvatar
                                        username={applicant.username}
                                        avatarUrl={applicant.avatar_url}
                                        size="xs"
                                      />
                                      <span>@{applicant.username ?? 'member'}</span>
                                    </button>
                                    <ProviderBadge provider={applicant.provider} compact />
                                  </div>
                                ) : null}
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleReviewCrew(req, 'approved')}
                                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-emerald-500 px-4 text-xs font-extrabold text-white hover:brightness-110 disabled:opacity-50"
                              >
                                {busy ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                  <Check className="h-4 w-4" />
                                )}
                                <span>Accept</span>
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleReviewCrew(req, 'rejected')}
                                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#FF4D5A]/50 bg-[#FF4D5A]/12 px-4 text-xs font-bold text-[#FF4D5A] hover:bg-[#FF4D5A]/20 disabled:opacity-50"
                              >
                                <X className="h-4 w-4" />
                                <span>Decline</span>
                              </button>
                            </div>
                          </div>

                          {req.description ? (
                            <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
                              {req.description}
                            </p>
                          ) : null}
                        </article>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            )
          ) : (
            <div className="space-y-3">
              {activeManageCrews.length === 0 && reviewedCrewEdits.length === 0 ? (
                <div
                  className={`rounded-2xl border bg-white p-8 text-center dark:bg-[var(--aftloz-surface)] ${
                    crewTab === 'approved'
                      ? 'border-emerald-500/35'
                      : 'border-[#FF4D5A]/35'
                  }`}
                >
                  <p className="font-display text-base font-bold text-zinc-900 dark:text-white">
                    {crewTab === 'approved'
                      ? 'No accepted crews'
                      : 'No rejected crew applications'}
                  </p>
                </div>
              ) : (
                <>
                  {activeManageCrews.length > 0 ? (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-zinc-200 bg-white px-4 py-3 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]">
                        <button
                          type="button"
                          onClick={toggleSelectAllCrews}
                          className="inline-flex min-h-[38px] items-center gap-2 rounded-xl px-2.5 text-xs font-bold text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800"
                        >
                          {selectedInActiveCrewTab.length === activeManageCrews.length ? (
                            <CheckSquare className="h-4 w-4 text-[#00F0FF]" />
                          ) : (
                            <Square className="h-4 w-4 text-zinc-400" />
                          )}
                          <span>
                            {selectedInActiveCrewTab.length === activeManageCrews.length
                              ? 'Deselect All'
                              : 'Select All'}
                          </span>
                        </button>

                        <div className="flex flex-wrap items-center gap-2">
                          {selectedInActiveCrewTab.length > 0 ? (
                            <button
                              type="button"
                              disabled={deletingIds}
                              onClick={() =>
                                void handleDeleteCrewIds(
                                  selectedInActiveCrewTab,
                                  `${selectedInActiveCrewTab.length} selected ${
                                    crewTab === 'approved' ? 'accepted' : 'rejected'
                                  } crew(s) removed`,
                                )
                              }
                              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#FF4D5A] px-3.5 text-xs font-extrabold text-white hover:brightness-110 disabled:opacity-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>
                                Delete Selected ({selectedInActiveCrewTab.length})
                              </span>
                            </button>
                          ) : null}

                          <button
                            type="button"
                            disabled={deletingIds}
                            onClick={() =>
                              setConfirmDeleteAllCrewsTab(
                                crewTab === 'approved' ? 'approved' : 'rejected',
                              )
                            }
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#FF4D5A]/50 bg-[#FF4D5A]/10 px-3.5 text-xs font-bold text-[#FF4D5A] hover:bg-[#FF4D5A]/20 disabled:opacity-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Delete All</span>
                          </button>
                        </div>
                      </div>

                      {confirmDeleteAllCrewsTab === crewTab ? (
                        <div
                          role="alertdialog"
                          aria-label="Confirm delete all"
                          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#FF4D5A]/60 bg-[#FF4D5A]/12 px-4 py-3"
                        >
                          <p className="text-xs font-bold text-rose-900 dark:text-rose-200">
                            Delete all {activeManageCrews.length}{' '}
                            {crewTab === 'approved'
                              ? 'accepted crews'
                              : 'rejected applications'}
                            ?
                            {crewTab === 'approved'
                              ? ' This also removes them from Community Crews.'
                              : ''}
                          </p>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={deletingIds}
                              onClick={() => setConfirmDeleteAllCrewsTab(null)}
                              className="min-h-[36px] rounded-xl border border-zinc-300 bg-white px-3 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={deletingIds}
                              onClick={() =>
                                void handleDeleteCrewIds(
                                  activeManageCrews.map((item) => item.id),
                                  `All ${activeManageCrews.length} ${
                                    crewTab === 'approved' ? 'accepted' : 'rejected'
                                  } entries deleted`,
                                )
                              }
                              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#FF4D5A] px-3.5 text-xs font-extrabold text-white hover:brightness-110 disabled:opacity-50"
                            >
                              {deletingIds ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Trash2 className="h-3.5 w-3.5" />
                              )}
                              <span>Confirm Delete All</span>
                            </button>
                          </div>
                        </div>
                      ) : null}

                      <div className="space-y-3">
                        {activeManageCrews.map((req) => {
                          const isChecked = selectedCrewIds.has(req.id);
                          const logoSrc = isSafeHttpUrl(req.logo_url) ? req.logo_url! : null;
                          const isApproved = req.status === 'approved';
                          const loc = req.crew_location?.trim() ?? '';

                          return (
                            <article
                              key={req.id}
                              className={`rounded-2xl border bg-white p-4 dark:bg-[var(--aftloz-surface)] ${
                                isApproved
                                  ? 'border-emerald-500/45'
                                  : 'border-[#FF4D5A]/45'
                              }`}
                            >
                              <div className="flex flex-wrap items-start justify-between gap-3">
                                <div className="flex items-start gap-3">
                                  <button
                                    type="button"
                                    onClick={() => toggleSelectCrewId(req.id)}
                                    aria-label={`Select ${req.crew_name}`}
                                    aria-pressed={isChecked}
                                    className="mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-zinc-600 hover:text-[#00F0FF] dark:text-zinc-300"
                                  >
                                    {isChecked ? (
                                      <CheckSquare className="h-5 w-5 text-[#00F0FF]" />
                                    ) : (
                                      <Square className="h-5 w-5 text-zinc-400" />
                                    )}
                                  </button>

                                  {logoSrc ? (
                                    <img
                                      src={logoSrc}
                                      alt={`${req.crew_name} logo`}
                                      className="h-12 w-12 shrink-0 rounded-xl border border-zinc-200 object-cover dark:border-zinc-700"
                                    />
                                  ) : null}

                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <h3 className="font-display text-base font-extrabold text-zinc-900 dark:text-white">
                                        {req.crew_name}
                                      </h3>
                                      <span
                                        className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${getCrewTypeBadgeClass(
                                          req.crew_type,
                                        )}`}
                                      >
                                        {formatCrewTypeLabel(req.crew_type)}
                                      </span>
                                      <span
                                        className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                                          isApproved
                                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                            : 'bg-[#FF4D5A]/15 text-[#FF4D5A]'
                                        }`}
                                      >
                                        {isApproved ? 'Accepted' : 'Rejected'}
                                      </span>
                                      {isApproved &&
                                      duplicateCrewNames.has(
                                        req.crew_name.trim().toLowerCase(),
                                      ) ? (
                                        <span className="inline-flex items-center gap-1 rounded-md border border-[#FFB800]/60 bg-[#FFB800]/15 px-2 py-0.5 text-[10px] font-extrabold text-amber-800 dark:text-[#FFB800]">
                                          <AlertTriangle
                                            className="h-3 w-3"
                                            aria-hidden="true"
                                          />
                                          <span>Duplicate Name</span>
                                        </span>
                                      ) : null}
                                    </div>
                                    <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                                      {loc ? `${loc} · ` : ''}@
                                      {req.requesterProfile?.username ?? 'member'} ·{' '}
                                      {formatRelativeTime(req.created_at)}
                                    </p>
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  disabled={deletingIds}
                                  onClick={() =>
                                    void handleDeleteCrewIds(
                                      [req.id],
                                      `Deleted "${req.crew_name}"`,
                                    )
                                  }
                                  aria-label={`Delete ${req.crew_name}`}
                                  className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-zinc-200 px-3 text-xs font-semibold text-zinc-600 hover:border-[#FF4D5A]/50 hover:bg-[#FF4D5A]/10 hover:text-[#FF4D5A] disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-300"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  <span>Delete</span>
                                </button>
                              </div>

                              {req.description ? (
                                <p className="mt-2.5 pl-9 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                                  {req.description}
                                </p>
                              ) : null}
                            </article>
                          );
                        })}
                      </div>
                    </>
                  ) : null}

                  {reviewedCrewEdits.length > 0 ? (
                    <div className="space-y-2.5 pt-2">
                      <p className="text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                        Reviewed Edit Requests ({reviewedCrewEdits.length})
                      </p>
                      {reviewedCrewEdits.map((editReq) => (
                        <article
                          key={editReq.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-white p-4 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded-md border border-[#00F0FF]/45 bg-[#00F0FF]/10 px-2 py-0.5 text-[10px] font-bold text-cyan-800 dark:text-[#00F0FF]">
                                Edit Request
                              </span>
                              <span className="font-display text-sm font-extrabold text-zinc-900 dark:text-white">
                                {editReq.crew_name}
                              </span>
                              <span className="text-xs text-zinc-500 dark:text-zinc-400">
                                ({formatCrewEditFieldLabel(editReq.edit_field)})
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-300">
                              {editReq.reason_note}
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={() => void handleDeleteCrewEdit(editReq.id)}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-zinc-200 px-2.5 text-xs font-semibold text-zinc-600 hover:border-[#FF4D5A]/50 hover:text-[#FF4D5A] dark:border-zinc-700 dark:text-zinc-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Remove</span>
                          </button>
                        </article>
                      ))}
                    </div>
                  ) : null}
                </>
              )}
            </div>
          )}
        </div>
      ) : null}

      {/* Sub-tab 2: Genre Requests & Crowd Suggestions */}
      {mainTab === 'genres' ? (
        <div className="space-y-4">
          <div className="rounded-2xl border border-zinc-200/80 bg-white p-4 sm:p-5 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-sm font-extrabold text-zinc-900 dark:text-white">
                  Direct Genre Manager
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Add or remove genres across the site instantly.
                </p>
              </div>
              <span className="rounded-md bg-zinc-100 px-2 py-0.5 font-mono text-[11px] font-bold text-zinc-600 dark:bg-white/[0.06] dark:text-zinc-300">
                {approvedGenres.length} active
              </span>
            </div>

            <form
              onSubmit={handleAddDirectGenre}
              className="mt-3 flex flex-wrap items-center gap-2"
            >
              <input
                type="text"
                maxLength={40}
                value={newDirectGenre}
                onChange={(e) => setNewDirectGenre(e.target.value)}
                placeholder="New genre name..."
                className="min-h-[40px] min-w-[200px] flex-1 rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs text-zinc-900 focus:border-[#00F0FF] focus:outline-none dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-white"
              />
              <button
                type="submit"
                disabled={addingGenre || !newDirectGenre.trim()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#00F0FF] px-4 text-xs font-extrabold text-[#05080d] hover:brightness-110 disabled:opacity-50"
              >
                {addingGenre ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                <span>Add Genre</span>
              </button>
            </form>

            {approvedGenres.length > 0 ? (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {approvedGenres.map((genreName) => {
                  const isProtected = genreName.toLowerCase() === 'undetermined';
                  const removing = deletingGenreName === genreName;
                  return (
                    <span
                      key={genreName}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-xs font-bold text-zinc-800 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-200"
                    >
                      <span>{genreName}</span>
                      {!isProtected ? (
                        <button
                          type="button"
                          disabled={removing}
                          onClick={() => void handleDeleteDirectGenre(genreName)}
                          aria-label={`Remove ${genreName}`}
                          className="inline-flex h-4 w-4 items-center justify-center rounded text-zinc-400 hover:bg-[#FF4D5A]/15 hover:text-[#FF4D5A] disabled:opacity-40"
                        >
                          {removing ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <X className="h-3 w-3" />
                          )}
                        </button>
                      ) : null}
                    </span>
                  );
                })}
              </div>
            ) : null}
          </div>

          <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-zinc-200 bg-zinc-100 p-1.5 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]">
            <button
              type="button"
              onClick={() => setGenreTab('pending')}
              className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold transition-colors ${
                genreTab === 'pending'
                  ? 'border border-[#00F0FF]/55 bg-[#00F0FF]/15 text-cyan-800 dark:text-[#00F0FF]'
                  : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
              }`}
            >
              <span>Pending</span>
              <span className="font-mono text-[11px] tabular-nums">({genrePendingTotal})</span>
            </button>
            <button
              type="button"
              onClick={() => setGenreTab('reviewed')}
              className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold transition-colors ${
                genreTab === 'reviewed'
                  ? 'border border-zinc-400/50 bg-white text-zinc-900 dark:border-zinc-600 dark:bg-[#090a0f] dark:text-white'
                  : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
              }`}
            >
              <span>Reviewed</span>
              <span className="font-mono text-[11px] tabular-nums">
                ({reviewedGenreRequests.length + reviewedGenreSuggestions.length})
              </span>
            </button>
          </div>

          {loading ? (
            <div className="h-40 animate-pulse rounded-2xl border border-zinc-200 bg-white dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]" />
          ) : genreTab === 'pending' ? (
            genrePendingTotal === 0 ? (
              <div className="rounded-2xl border border-[#00F0FF]/30 bg-white p-8 text-center dark:bg-[var(--aftloz-surface)]">
                <Tag className="mx-auto h-8 w-8 text-[#00F0FF]" aria-hidden="true" />
                <p className="mt-3 font-display text-base font-bold text-zinc-900 dark:text-white">
                  No pending genre requests
                </p>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                  Custom genre requests and crowd genre suggestions appear here.
                </p>
              </div>
            ) : (
              <div className="space-y-5">
                {pendingGenreRequests.length > 0 ? (
                  <div className="space-y-3">
                    <p className="text-xs font-bold uppercase tracking-wider text-cyan-700 dark:text-[#00F0FF]">
                      New Genre Requests ({pendingGenreRequests.length})
                    </p>
                    {pendingGenreRequests.map((req) => {
                      const requester = req.requesterProfile;
                      const busy = busyId === req.id;
                      return (
                        <article
                          key={req.id}
                          className="rounded-2xl border border-[#00F0FF]/45 bg-white p-5 dark:bg-[var(--aftloz-surface)]"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-4">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="rounded-md border border-[#00F0FF]/55 bg-[#00F0FF]/15 px-2 py-0.5 text-[10px] font-extrabold uppercase text-cyan-800 dark:text-[#00F0FF]">
                                  New Genre
                                </span>
                                <h3 className="font-display text-lg font-extrabold text-zinc-900 dark:text-white">
                                  {req.requested_genre}
                                </h3>
                              </div>
                              {req.trackTitle ? (
                                <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-300">
                                  For post:{' '}
                                  {req.track_id ? (
                                    <button
                                      type="button"
                                      onClick={() => onJumpToTrack(req.track_id!)}
                                      className="font-bold text-cyan-700 hover:underline dark:text-[#00F0FF]"
                                    >
                                      &quot;{req.trackTitle}&quot;
                                    </button>
                                  ) : (
                                    <span className="font-bold">&quot;{req.trackTitle}&quot;</span>
                                  )}
                                </p>
                              ) : null}
                              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                                {requester ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      requester.username &&
                                      onNavigateToProfile(requester.username)
                                    }
                                    className="inline-flex items-center gap-1.5 font-semibold text-zinc-800 hover:underline dark:text-zinc-200"
                                  >
                                    <UserAvatar
                                      username={requester.username}
                                      avatarUrl={requester.avatar_url}
                                      size="xs"
                                    />
                                    <span>
                                      {getDisplayName(
                                        requester,
                                        `@${requester.username ?? 'member'}`,
                                      )}
                                    </span>
                                  </button>
                                ) : null}
                                <ProviderBadge provider={requester?.provider} compact />
                                <span>· {formatRelativeTime(req.created_at)}</span>
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void handleReviewGenreRequest(req, 'approved')
                                }
                                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 text-xs font-extrabold text-white hover:brightness-110 disabled:opacity-50"
                              >
                                {busy ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                  <Check className="h-4 w-4" />
                                )}
                                <span>Approve</span>
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void handleReviewGenreRequest(req, 'rejected')
                                }
                                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#FF4D5A]/50 bg-[#FF4D5A]/12 px-3.5 text-xs font-bold text-[#FF4D5A] hover:bg-[#FF4D5A]/20 disabled:opacity-50"
                              >
                                <X className="h-4 w-4" />
                                <span>Decline</span>
                              </button>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                ) : null}

                {pendingGenreSuggestions.length > 0 ? (
                  <div className="space-y-3">
                    <p className="text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-[#FFB800]">
                      Crowd Genre Suggestions ({pendingGenreSuggestions.length})
                    </p>
                    {pendingGenreSuggestions.map((sug) => {
                      const suggester = sug.suggesterProfile;
                      const busy = busyId === sug.id;
                      return (
                        <article
                          key={sug.id}
                          className="rounded-2xl border border-[#FFB800]/45 bg-white p-5 dark:bg-[var(--aftloz-surface)]"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-4">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="rounded-md border border-[#FFB800]/55 bg-[#FFB800]/15 px-2 py-0.5 text-[10px] font-extrabold uppercase text-amber-800 dark:text-[#FFB800]">
                                  Crowd Suggestion
                                </span>
                                <h3 className="font-display text-lg font-extrabold text-zinc-900 dark:text-white">
                                  {sug.suggested_genre}
                                </h3>
                                {sug.is_new_genre ? (
                                  <span className="rounded-md border border-[#00F0FF]/45 bg-[#00F0FF]/12 px-2 py-0.5 text-[10px] font-bold text-cyan-700 dark:text-[#00F0FF]">
                                    New Genre
                                  </span>
                                ) : null}
                              </div>

                              <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-300">
                                Post:{' '}
                                <button
                                  type="button"
                                  onClick={() =>
                                    onJumpToTrack(
                                      sug.track_id,
                                      sug.trackMediaType ?? undefined,
                                    )
                                  }
                                  className="font-bold text-cyan-700 hover:underline dark:text-[#00F0FF]"
                                >
                                  &quot;{sug.trackTitle ?? 'View post'}&quot;
                                </button>{' '}
                                <span className="text-zinc-400">(currently Undetermined)</span>
                              </p>

                              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                                {suggester ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      suggester.username &&
                                      onNavigateToProfile(suggester.username)
                                    }
                                    className="inline-flex items-center gap-1.5 font-semibold text-zinc-800 hover:underline dark:text-zinc-200"
                                  >
                                    <UserAvatar
                                      username={suggester.username}
                                      avatarUrl={suggester.avatar_url}
                                      size="xs"
                                    />
                                    <span>
                                      {getDisplayName(
                                        suggester,
                                        `@${suggester.username ?? 'member'}`,
                                      )}
                                    </span>
                                  </button>
                                ) : null}
                                <ProviderBadge provider={suggester?.provider} compact />
                                <span>· {formatRelativeTime(sug.created_at)}</span>
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void handleReviewGenreSuggestion(sug, 'approved')
                                }
                                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 text-xs font-extrabold text-white hover:brightness-110 disabled:opacity-50"
                              >
                                {busy ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                  <Check className="h-4 w-4" />
                                )}
                                <span>Apply Tag</span>
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void handleReviewGenreSuggestion(sug, 'rejected')
                                }
                                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#FF4D5A]/50 bg-[#FF4D5A]/12 px-3.5 text-xs font-bold text-[#FF4D5A] hover:bg-[#FF4D5A]/20 disabled:opacity-50"
                              >
                                <X className="h-4 w-4" />
                                <span>Decline</span>
                              </button>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            )
          ) : reviewedGenreRequests.length === 0 &&
            reviewedGenreSuggestions.length === 0 ? (
            <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]">
              <p className="font-display text-base font-bold text-zinc-900 dark:text-white">
                No reviewed genre entries
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {reviewedGenreRequests.map((req) => (
                <article
                  key={req.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-white p-4 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-sm font-extrabold text-zinc-900 dark:text-white">
                        {req.requested_genre}
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                          req.status === 'approved'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-[#FF4D5A]/15 text-[#FF4D5A]'
                        }`}
                      >
                        {req.status}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                      New genre request · {formatRelativeTime(req.created_at)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDeleteGenreRequest(req.id)}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-zinc-200 px-2.5 text-xs font-semibold text-zinc-600 hover:border-[#FF4D5A]/50 hover:text-[#FF4D5A] dark:border-zinc-700 dark:text-zinc-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete</span>
                  </button>
                </article>
              ))}

              {reviewedGenreSuggestions.map((sug) => (
                <article
                  key={sug.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-white p-4 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-sm font-extrabold text-zinc-900 dark:text-white">
                        {sug.suggested_genre}
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                          sug.status === 'approved'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-[#FF4D5A]/15 text-[#FF4D5A]'
                        }`}
                      >
                        {sug.status}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                      Suggestion for &quot;{sug.trackTitle ?? 'Post'}&quot; ·{' '}
                      {formatRelativeTime(sug.created_at)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDeleteGenreSuggestion(sug.id)}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-zinc-200 px-2.5 text-xs font-semibold text-zinc-600 hover:border-[#FF4D5A]/50 hover:text-[#FF4D5A] dark:border-zinc-700 dark:text-zinc-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete</span>
                  </button>
                </article>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {/* Sub-tab 3: Trade Disputes / Admin Trade Dispute Inspector */}
      {mainTab === 'disputes' ? (
        <div className="space-y-4">
          {loading ? (
            <div className="h-40 animate-pulse rounded-2xl border border-zinc-200 bg-white dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]" />
          ) : disputedRooms.length === 0 ? (
            <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]">
              <ShieldCheck
                className="mx-auto h-8 w-8 text-emerald-500"
                aria-hidden="true"
              />
              <p className="mt-3 font-display text-base font-bold text-zinc-900 dark:text-white">
                No active trade disputes
              </p>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                Verify Vault fake-track reports pause the trade and land here for Owner review.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {disputedRooms.map((room) => {
                const busy = busyId === room.id;
                const reporterId = room.disputed_by_id ?? room.verify_reported_by;
                const reporterProfile =
                  reporterId === room.owner_id ? room.ownerProfile : room.requesterProfile;
                const counterProfile =
                  room.counter_disputed_by_id === room.owner_id
                    ? room.ownerProfile
                    : room.requesterProfile;
                const tradeTitle =
                  room.targetTrack?.title ??
                  room.targetBounty?.offering_title ??
                  room.targetBounty?.looking_for ??
                  'Trade Room';

                const isFlagging = flagRoomId === room.id;

                const ownerSafeUrl = room.owner_full_track_url && isSafeHttpUrl(room.owner_full_track_url) ? room.owner_full_track_url : '';
                const requesterSafeUrl = room.requester_full_track_url && isSafeHttpUrl(room.requester_full_track_url) ? room.requester_full_track_url : '';

                return (
                  <article
                    key={room.id}
                    className="overflow-hidden rounded-2xl border border-red-500/45 bg-white shadow-xl dark:bg-[var(--aftloz-surface)]"
                  >
                    {/* Header bar */}
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 bg-red-500/10 px-5 py-3.5 dark:border-[#1f2432] dark:bg-red-500/15">
                      <div className="flex items-center gap-2.5">
                        <span className="rounded-md border border-red-500/55 bg-red-500/20 px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wider text-red-600 dark:text-red-300">
                          Verify Vault Dispute
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => room.ownerProfile?.username && onNavigateToProfile(room.ownerProfile.username)}
                            className="flex items-center gap-1.5 hover:underline"
                          >
                            <UserAvatar
                              username={room.ownerProfile?.username}
                              avatarUrl={room.ownerProfile?.avatar_url}
                              size="sm"
                            />
                            <span className="font-display text-xs font-bold text-zinc-900 dark:text-white">
                              {getDisplayName(room.ownerProfile)}
                            </span>
                            <ProviderBadge provider={room.owner_provider} />
                          </button>
                          <span className="text-xs text-zinc-400">↔</span>
                          <button
                            type="button"
                            onClick={() => room.requesterProfile?.username && onNavigateToProfile(room.requesterProfile.username)}
                            className="flex items-center gap-1.5 hover:underline"
                          >
                            <UserAvatar
                              username={room.requesterProfile?.username}
                              avatarUrl={room.requesterProfile?.avatar_url}
                              size="sm"
                            />
                            <span className="font-display text-xs font-bold text-zinc-900 dark:text-white">
                              {getDisplayName(room.requesterProfile)}
                            </span>
                            <ProviderBadge provider={room.requester_provider} />
                          </button>
                        </div>
                      </div>

                      <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                        {room.disputed_at ? formatRelativeTime(room.disputed_at) : 'Active'}
                      </span>
                    </div>

                    <div className="space-y-4 p-5">
                      {/* Dispute & Counter Dispute Callouts */}
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        <div className="rounded-xl border border-red-500/30 bg-red-500/8 p-3.5 text-xs">
                          <p className="font-bold text-red-600 dark:text-red-300">
                            Reported by {getDisplayName(reporterProfile, 'Participant')}:
                          </p>
                          <p className="mt-1 text-zinc-800 dark:text-zinc-100">
                            &ldquo;{room.dispute_reason ?? room.verify_report_reason ?? 'Mismatched or fake file'}&rdquo;
                          </p>
                        </div>

                        {room.counter_dispute_reason ? (
                          <div className="rounded-xl border border-amber-500/35 bg-amber-500/8 p-3.5 text-xs">
                            <p className="font-bold text-amber-700 dark:text-amber-300">
                              Counter-report by {getDisplayName(counterProfile, 'Partner')}:
                            </p>
                            <p className="mt-1 text-zinc-800 dark:text-zinc-100">
                              &ldquo;{room.counter_dispute_reason}&rdquo;
                            </p>
                          </div>
                        ) : (
                          <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 text-xs text-zinc-500 dark:border-[#1f2432] dark:bg-black/20 dark:text-zinc-400">
                            <p className="font-bold text-zinc-700 dark:text-zinc-300">Counter-report:</p>
                            <p className="mt-1">No counter-reason submitted by partner.</p>
                          </div>
                        )}
                      </div>

                      {/* Step 1 Demo Evidence */}
                      <div>
                        <h3 className="font-display text-xs font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                          Step 1 Sample / Demo Evidence
                        </h3>
                        <div className="mt-2 grid grid-cols-1 gap-3 md:grid-cols-2">
                          {room.targetTrack ? (
                            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]">
                              <p className="text-[11px] font-bold text-zinc-500">Target Track Demo</p>
                              <p className="font-display text-xs font-bold text-zinc-900 dark:text-white">
                                {room.targetTrack.title}
                              </p>
                              <div className="mt-2">
                                {room.targetTrack.media_type === 'video' ? (
                                  <VideoSnippetPlayer
                                    trackId={room.targetTrack.id}
                                    videoUrl={room.targetTrack.audio_url}
                                    initialDurationSeconds={room.targetTrack.duration_seconds}
                                    title={room.targetTrack.title}
                                  />
                                ) : (
                                  <WaveformPlayer
                                    trackId={room.targetTrack.id}
                                    audioUrl={room.targetTrack.audio_url}
                                    initialDurationSeconds={room.targetTrack.duration_seconds}
                                    trackTitle={room.targetTrack.title}
                                  />
                                )}
                              </div>
                            </div>
                          ) : null}

                          {room.offers && room.offers.length > 0 ? (
                            <div className="space-y-2">
                              <p className="text-[11px] font-bold text-zinc-500">Exchanged Offers ({room.offers.length})</p>
                              {room.offers.map((offer) => (
                                <div key={offer.id} className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]">
                                  <div className="flex items-center justify-between text-xs">
                                    <span className="font-bold text-zinc-900 dark:text-white">{offer.title}</span>
                                    <span className={`rounded px-1.5 py-0.5 text-[10px] font-extrabold uppercase ${
                                      offer.status === 'accepted' ? 'bg-emerald-500/15 text-emerald-500' : 'bg-zinc-200 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400'
                                    }`}>
                                      {offer.status}
                                    </span>
                                  </div>
                                  <div className="mt-2">
                                    {offer.media_type === 'video' ? (
                                      <VideoSnippetPlayer
                                        trackId={offer.id}
                                        videoUrl={offer.media_url}
                                        initialDurationSeconds={offer.duration_seconds}
                                        title={offer.title}
                                      />
                                    ) : (
                                      <WaveformPlayer
                                        trackId={offer.id}
                                        audioUrl={offer.media_url}
                                        initialDurationSeconds={offer.duration_seconds}
                                        trackTitle={offer.title}
                                      />
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          ) : null}
                        </div>
                      </div>

                      {/* Step 2 Full-Track Vault Side-by-Side (Unsealed for Owner) */}
                      <div className="rounded-2xl border border-amber-500/35 bg-amber-500/5 p-4 dark:border-amber-500/25 dark:bg-amber-500/8">
                        <div className="flex items-center gap-2">
                          <Unlock className="h-4 w-4 text-amber-500" />
                          <h3 className="font-display text-xs font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                            Step 2 Full-Track Vault (Unsealed for Owner Inspector)
                          </h3>
                        </div>

                        <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2">
                          {/* Owner Vault */}
                          <div className="rounded-xl border border-zinc-200 bg-white p-3.5 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]">
                            <div className="flex items-center justify-between">
                              <span className="font-display text-xs font-extrabold text-zinc-900 dark:text-white">
                                {getDisplayName(room.ownerProfile)}&apos;s Full Track
                              </span>
                              <span className="font-mono text-[11px] text-zinc-400">
                                {room.owner_vault_duration_seconds ? formatAudioTime(room.owner_vault_duration_seconds) : 'Full Vault'}
                              </span>
                            </div>
                            <p className="mt-1 text-xs font-medium text-zinc-700 dark:text-zinc-200">
                              {room.owner_full_title ?? 'Untitled Vault Track'}
                            </p>
                            <div className="mt-2.5">
                              {ownerSafeUrl ? (
                                room.owner_full_media_type === 'video' ? (
                                  <VideoSnippetPlayer
                                    trackId={`${room.id}-owner-vault`}
                                    videoUrl={ownerSafeUrl}
                                    initialDurationSeconds={room.owner_vault_duration_seconds ?? null}
                                    title={room.owner_full_title ?? 'Owner Vault'}
                                  />
                                ) : (
                                  <WaveformPlayer
                                    trackId={`${room.id}-owner-vault`}
                                    audioUrl={ownerSafeUrl}
                                    initialDurationSeconds={room.owner_vault_duration_seconds ?? null}
                                    trackTitle={room.owner_full_title ?? 'Owner Vault'}
                                  />
                                )
                              ) : (
                                <p className="text-xs text-amber-600 dark:text-amber-400 font-medium">Vault not yet locked in by Owner.</p>
                              )}
                            </div>
                          </div>

                          {/* Requester Vault */}
                          <div className="rounded-xl border border-zinc-200 bg-white p-3.5 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]">
                            <div className="flex items-center justify-between">
                              <span className="font-display text-xs font-extrabold text-zinc-900 dark:text-white">
                                {getDisplayName(room.requesterProfile)}&apos;s Full Track
                              </span>
                              <span className="font-mono text-[11px] text-zinc-400">
                                {room.requester_vault_duration_seconds ? formatAudioTime(room.requester_vault_duration_seconds) : 'Full Vault'}
                              </span>
                            </div>
                            <p className="mt-1 text-xs font-medium text-zinc-700 dark:text-zinc-200">
                              {room.requester_full_title ?? 'Untitled Vault Track'}
                            </p>
                            <div className="mt-2.5">
                              {requesterSafeUrl ? (
                                room.requester_full_media_type === 'video' ? (
                                  <VideoSnippetPlayer
                                    trackId={`${room.id}-requester-vault`}
                                    videoUrl={requesterSafeUrl}
                                    initialDurationSeconds={room.requester_vault_duration_seconds ?? null}
                                    title={room.requester_full_title ?? 'Requester Vault'}
                                  />
                                ) : (
                                  <WaveformPlayer
                                    trackId={`${room.id}-requester-vault`}
                                    audioUrl={requesterSafeUrl}
                                    initialDurationSeconds={room.requester_vault_duration_seconds ?? null}
                                    trackTitle={room.requester_full_title ?? 'Requester Vault'}
                                  />
                                )
                              ) : (
                                <p className="text-xs text-amber-600 dark:text-amber-400 font-medium">Vault not yet locked in by Partner.</p>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Trade Chat Log */}
                      <div>
                        <div className="flex items-center gap-2">
                          <MessageCircle className="h-4 w-4 text-zinc-500" />
                          <h3 className="font-display text-xs font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                            Trade Chat Log ({room.messages?.length ?? 0} messages)
                          </h3>
                        </div>
                        <div className="mt-2 max-h-48 space-y-2 overflow-y-auto rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-[#1f2432] dark:bg-black/30">
                          {room.messages && room.messages.length > 0 ? (
                            room.messages.map((msg) => (
                              <div key={msg.id} className="flex items-start gap-2 text-xs">
                                <UserAvatar
                                  username={msg.senderProfile?.username}
                                  avatarUrl={msg.senderProfile?.avatar_url}
                                  size="sm"
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-2">
                                    <span className="font-bold text-zinc-900 dark:text-white">
                                      {getDisplayName(msg.senderProfile)}
                                    </span>
                                    <span className="font-mono text-[10px] text-zinc-400">
                                      {formatRelativeTime(msg.created_at)}
                                    </span>
                                  </div>
                                  <p className="mt-0.5 text-zinc-700 dark:text-zinc-200">{msg.body}</p>
                                  {msg.media_url ? (
                                    <RichMediaAttachment mediaUrl={msg.media_url} mediaType={msg.media_type} compact />
                                  ) : null}
                                </div>
                              </div>
                            ))
                          ) : (
                            <p className="text-xs text-zinc-500 italic text-center py-2">No messages in room chat.</p>
                          )}
                        </div>
                      </div>

                      {/* Scammer Ban Drawer (if toggled) */}
                      {isFlagging ? (
                        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-4 space-y-3">
                          <div className="flex items-center justify-between">
                            <span className="font-display text-xs font-extrabold text-red-600 dark:text-red-300">
                              Flag &amp; Ban Scammer Participant
                            </span>
                            <button
                              type="button"
                              onClick={() => setFlagRoomId(null)}
                              className="text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </div>

                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div>
                              <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-300">
                                Choose Scammer to Ban
                              </label>
                              <select
                                value={flagSide}
                                onChange={(e) => setFlagSide(e.target.value as 'owner' | 'requester')}
                                className="mt-1 w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-900 dark:border-zinc-700 dark:bg-[var(--aftloz-surface)] dark:text-white"
                              >
                                <option value="owner">
                                  {getDisplayName(room.ownerProfile)} (Owner)
                                </option>
                                <option value="requester">
                                  {getDisplayName(room.requesterProfile)} (Partner)
                                </option>
                              </select>
                            </div>

                            <div>
                              <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-300">
                                Ban Duration
                              </label>
                              <select
                                value={flagPresetIdx}
                                onChange={(e) => setFlagPresetIdx(Number(e.target.value))}
                                className="mt-1 w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-900 dark:border-zinc-700 dark:bg-[var(--aftloz-surface)] dark:text-white"
                              >
                                {BAN_PRESETS.map((p, idx) => (
                                  <option key={p.label} value={idx}>
                                    {p.label}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-300">
                              Ban Reason / Violation Note
                            </label>
                            <input
                              type="text"
                              value={flagReason}
                              onChange={(e) => setFlagReason(e.target.value)}
                              className="mt-1 w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-900 dark:border-zinc-700 dark:bg-[var(--aftloz-surface)] dark:text-white"
                            />
                          </div>

                          <div className="flex justify-end gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => setFlagRoomId(null)}
                              className="rounded-xl border border-zinc-200 px-3 py-2 text-xs font-bold text-zinc-600 dark:border-zinc-700 dark:text-zinc-300"
                            >
                              Abort
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                const targetProf = flagSide === 'owner' ? room.ownerProfile : room.requesterProfile;
                                if (!targetProf) return;
                                if (targetProf.is_owner) {
                                  showError('Cannot ban site owner profile.');
                                  return;
                                }
                                void handleResolveDispute(room, 'flag_scammer', targetProf.id, targetProf.provider as AuthProviderType);
                              }}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-extrabold text-white hover:brightness-110 disabled:opacity-50"
                            >
                              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Ban className="h-3.5 w-3.5" />}
                              <span>Confirm Scammer Ban &amp; Cancel Trade</span>
                            </button>
                          </div>
                        </div>
                      ) : null}

                      {/* Verdict Action Bar */}
                      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-zinc-200 dark:border-[#1f2432]">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setFlagRoomId(room.id)}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-red-500/50 bg-red-500/10 px-3 text-xs font-bold text-red-600 hover:bg-red-500/20 dark:text-red-300 disabled:opacity-50"
                        >
                          <Ban className="h-3.5 w-3.5" />
                          <span>Flag &amp; Ban Scammer</span>
                        </button>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleResolveDispute(room, 'cancel_refund')}
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-red-600 px-3.5 text-xs font-extrabold text-white hover:brightness-110 disabled:opacity-50"
                          >
                            {busy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <X className="h-3.5 w-3.5" />
                            )}
                            <span>Cancel Trade &amp; Lock</span>
                          </button>

                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleResolveDispute(room, 'clear_dispute')}
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-extrabold text-white hover:brightness-110 disabled:opacity-50"
                          >
                            {busy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Check className="h-3.5 w-3.5" />
                            )}
                            <span>Mark Valid &amp; Resume</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      {/* Sub-tab 4: Site Requests */}
      {mainTab === 'site_requests' ? (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-zinc-200 bg-zinc-100 p-1.5 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]">
            {(['pending', 'reviewed', 'resolved'] as const).map((statusKey) => {
              const count = siteRequests.filter((s) => s.status === statusKey).length;
              const active = siteTab === statusKey;
              return (
                <button
                  key={statusKey}
                  type="button"
                  onClick={() => setSiteTab(statusKey)}
                  className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-bold capitalize transition-colors ${
                    active
                      ? 'border border-emerald-500/45 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                      : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                  }`}
                >
                  <span>{statusKey}</span>
                  <span className="font-mono text-[11px] tabular-nums">({count})</span>
                </button>
              );
            })}
          </div>

          {loading ? (
            <div className="h-40 animate-pulse rounded-2xl border border-zinc-200 bg-white dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]" />
          ) : filteredSiteRequests.length === 0 ? (
            <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]">
              <MessageSquarePlus
                className="mx-auto h-8 w-8 text-emerald-500"
                aria-hidden="true"
              />
              <p className="mt-3 font-display text-base font-bold text-zinc-900 dark:text-white">
                No {siteTab} site requests
              </p>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                User suggestions and bug reports show up here.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredSiteRequests.map((req) => {
                const requester = req.requesterProfile;
                const busy = busyId === req.id;
                return (
                  <article
                    key={req.id}
                    className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded-md border px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                              req.category === 'bug'
                                ? 'border-[#FF4D5A]/55 bg-[#FF4D5A]/15 text-[#FF4D5A]'
                                : req.category === 'idea'
                                  ? 'border-[#00F0FF]/50 bg-[#00F0FF]/12 text-cyan-800 dark:text-[#00F0FF]'
                                  : 'border-amber-500/45 bg-amber-500/12 text-amber-800 dark:text-[#FFB800]'
                            }`}
                          >
                            {req.category === 'bug'
                              ? '🐛 Bug'
                              : req.category === 'idea'
                                ? '💡 Idea'
                                : req.category}
                          </span>
                          {requester ? (
                            <button
                              type="button"
                              onClick={() =>
                                requester.username &&
                                onNavigateToProfile(requester.username)
                              }
                              className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-800 hover:underline dark:text-zinc-200"
                            >
                              <UserAvatar
                                username={requester.username}
                                avatarUrl={requester.avatar_url}
                                size="xs"
                              />
                              <span>
                                {getDisplayName(
                                  requester,
                                  `@${requester.username ?? 'member'}`,
                                )}
                              </span>
                            </button>
                          ) : null}
                          <ProviderBadge provider={requester?.provider} compact />
                          <span className="text-xs text-zinc-400">
                            · {formatRelativeTime(req.created_at)}
                          </span>
                        </div>

                        <p className="mt-2.5 whitespace-pre-wrap text-sm leading-relaxed text-zinc-800 dark:text-zinc-200">
                          {req.description}
                        </p>

                        {req.media_url && isSafeHttpUrl(req.media_url) ? (
                          req.media_type === 'video' ? (
                            <video
                              src={req.media_url}
                              controls
                              playsInline
                              preload="metadata"
                              className="mt-3 max-h-64 w-full max-w-md rounded-xl border border-zinc-200 bg-black dark:border-zinc-800"
                            />
                          ) : (
                            <a
                              href={req.media_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mt-3 inline-block overflow-hidden rounded-xl border border-zinc-200 transition-opacity hover:opacity-90 dark:border-zinc-800"
                            >
                              <img
                                src={req.media_url}
                                alt="Feedback attachment"
                                className="max-h-64 w-auto max-w-full object-contain"
                              />
                            </a>
                          )
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {req.status !== 'reviewed' ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void handleUpdateSiteRequestStatus(req, 'reviewed')
                            }
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-[#00F0FF]/45 bg-[#00F0FF]/12 px-3 text-xs font-bold text-cyan-700 hover:bg-[#00F0FF]/20 disabled:opacity-50 dark:text-[#00F0FF]"
                          >
                            <span>Mark Reviewed</span>
                          </button>
                        ) : null}

                        {req.status !== 'resolved' ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void handleUpdateSiteRequestStatus(req, 'resolved')
                            }
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-emerald-500 px-3 text-xs font-extrabold text-white hover:brightness-110 disabled:opacity-50"
                          >
                            <Check className="h-3.5 w-3.5" />
                            <span>Resolve</span>
                          </button>
                        ) : null}

                        <button
                          type="button"
                          onClick={() => void handleDeleteSiteRequest(req.id)}
                          aria-label="Delete site request"
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-zinc-200 px-2.5 text-xs font-semibold text-zinc-600 hover:border-[#FF4D5A]/50 hover:text-[#FF4D5A] dark:border-zinc-700 dark:text-zinc-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      {/* Sub-tab 4: Request Alerts */}
      {mainTab === 'alerts' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
              Crew applications, crew edits, genre reviews, and site requests
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {unreadAlertsCount > 0 ? (
                <button
                  type="button"
                  onClick={() => void onMarkAllAlertsRead()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 text-xs font-bold text-cyan-700 hover:border-[#00F0FF]/50 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)] dark:text-[#00F0FF]"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  <span>Mark all read</span>
                </button>
              ) : null}
              {ownerAlerts.length > 0 ? (
                confirmDeleteAllAlerts ? (
                  <div className="flex items-center gap-1.5 rounded-xl border border-[#FF4D5A]/50 bg-[#FF4D5A]/10 px-2.5 py-1">
                    <button
                      type="button"
                      onClick={() => {
                        void onDeleteAllAlerts();
                        setConfirmDeleteAllAlerts(false);
                      }}
                      className="min-h-[30px] rounded-lg bg-[#FF4D5A] px-2.5 text-xs font-extrabold text-white"
                    >
                      Confirm Clear
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteAllAlerts(false)}
                      className="min-h-[30px] rounded-lg px-2 text-xs font-semibold text-zinc-600 dark:text-zinc-300"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteAllAlerts(true)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 text-xs font-bold text-zinc-600 hover:border-[#FF4D5A]/50 hover:text-[#FF4D5A] dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)] dark:text-zinc-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Clear Alerts</span>
                  </button>
                )
              ) : null}
            </div>
          </div>

          {ownerAlerts.length === 0 ? (
            <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]">
              <Bell className="mx-auto h-8 w-8 text-zinc-400" aria-hidden="true" />
              <p className="mt-3 font-display text-base font-bold text-zinc-900 dark:text-white">
                No owner request alerts
              </p>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                Incoming review pings show up here.
              </p>
            </div>
          ) : (
            <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white divide-y divide-zinc-100 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)] dark:divide-zinc-800/80">
              {ownerAlerts.map((alert) => {
                const actorName = getDisplayName(alert.actorProfile, '@member');
                const isDisputeAlert = alert.type === 'trade_fake_report';
                const isGenreAlert =
                  alert.type === 'genre_request' || alert.type === 'genre_suggestion';
                const isSiteAlert = alert.type === 'site_request';
                const label = isDisputeAlert
                  ? `${actorName} reported a fake track in "${alert.metadata?.trackTitle ?? 'Trade Vault'}"`
                  : alert.type === 'crew_request'
                    ? `${actorName} submitted crew "${alert.metadata?.crewName ?? 'Crew'}"`
                    : alert.type === 'crew_edit'
                      ? `${actorName} requested an edit for "${alert.metadata?.crewName ?? 'Crew'}"`
                      : alert.type === 'genre_request'
                        ? `${actorName} requested new genre "${alert.metadata?.genreName ?? 'Genre'}"`
                        : alert.type === 'site_request'
                          ? alert.metadata?.siteRequestCategory === 'bug'
                            ? `${actorName} reported a bug`
                            : `${actorName} shared a site idea`
                          : `${actorName} suggested genre "${alert.metadata?.genreName ?? 'Genre'}"`;

                return (
                  <div
                    key={alert.id}
                    className={`flex items-start justify-between gap-3 px-4 py-3.5 ${
                      !alert.is_read ? 'bg-[#FFB800]/[0.08]' : 'opacity-85'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (!alert.is_read) void onMarkAlertRead(alert.id);
                        setMainTab(
                          isDisputeAlert
                            ? 'disputes'
                            : isSiteAlert
                              ? 'site_requests'
                              : isGenreAlert
                                ? 'genres'
                                : 'crews',
                        );
                      }}
                      className="flex min-w-0 flex-1 items-start gap-3 text-left"
                    >
                      <UserAvatar
                        username={alert.actorProfile?.username}
                        avatarUrl={alert.actorProfile?.avatar_url}
                        size="sm"
                        className="mt-0.5 shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="mb-1 flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${
                              isDisputeAlert
                                ? 'border-red-500/50 bg-red-500/15 text-red-500 dark:text-red-300'
                                : isSiteAlert
                                  ? 'border-emerald-500/45 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                                  : isGenreAlert
                                    ? 'border-[#00F0FF]/45 bg-[#00F0FF]/12 text-cyan-700 dark:text-[#00F0FF]'
                                    : 'border-[#FFB800]/50 bg-[#FFB800]/15 text-amber-800 dark:text-[#FFB800]'
                            }`}
                          >
                            {isDisputeAlert
                              ? 'Trade Dispute'
                              : isSiteAlert
                                ? 'Site Request'
                                : isGenreAlert
                                  ? 'Genre Review'
                                  : 'Crew Review'}
                          </span>
                          <ProviderBadge provider={alert.actorProfile?.provider} compact />
                        </div>
                        <p className="text-xs font-bold text-zinc-900 dark:text-white">
                          {label}
                        </p>
                        {alert.metadata?.preview ? (
                          <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                            {alert.metadata.preview}
                          </p>
                        ) : null}
                        <p className="mt-1 font-mono text-[10px] tabular-nums text-zinc-400">
                          {formatRelativeTime(alert.created_at)}
                        </p>
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center gap-1">
                      {!alert.is_read ? (
                        <span
                          aria-label="Unread"
                          className="h-2 w-2 rounded-full bg-[#FFB800]"
                        />
                      ) : null}
                      <button
                        type="button"
                        onClick={() => void onDeleteAlert(alert.id)}
                        aria-label="Delete alert"
                        className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl text-zinc-400 hover:bg-[#FF4D5A]/15 hover:text-[#FF4D5A]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}
