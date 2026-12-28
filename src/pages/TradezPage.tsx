import type {Session, User} from '@supabase/supabase-js';
import {
  ArrowUpDown,
  Bookmark,
  Check,
  ChevronDown,
  Crown,
  LayoutGrid,
  Loader2,
  Megaphone,
  Plus,
  Radio,
  RefreshCw,
  Rows3,
  Search,
  ShieldAlert,
  Tag,
  X,
} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import {HomeView} from '../components/home/HomeView';
import {DiscordSidebar, type SidebarChannel} from '../components/layout/DiscordSidebar';
import {ErrorBoundary} from '../components/layout/ErrorBoundary';
import {MemberListSidebar} from '../components/layout/MemberListSidebar';
import {MiniPlayerBar} from '../components/layout/MiniPlayerBar';
import {Navbar} from '../components/layout/Navbar';
import {
  SpotifyBrandIcon,
  TikTokLogoIcon,
  YouTubeBrandIcon,
} from '../components/layout/ProviderBadge';
import {ProfilePreviewPopover} from '../components/profile/ProfilePreviewPopover';
import {useAudioPlayer} from '../context/AudioPlayerContext';
import {ProfilePopoverProvider} from '../context/ProfilePopoverContext';
import {useSavedTracks} from '../context/SavedTracksContext';
import {useToast} from '../context/ToastContext';
import {useDebouncedReactions} from '../hooks/useDebouncedReactions';
import type {AchievementStats} from '../lib/achievements';
import {parseExternalEmbedUrl} from '../lib/embedMedia';
import {subscribeTrackPlayIncrement} from '../lib/playCounter';
import {playRewardSound} from '../lib/rewardSound';
import type {AppRoute, FeedMediaFilter} from '../lib/routing';
import {genreNameSchema, isSafeHttpUrl} from '../lib/validation';
import {achievementService} from '../services/achievementService';
import {
  announcementService,
  type OwnerTypingState,
} from '../services/announcementService';
import {authService, isProfileTimedOut} from '../services/authService';
import {crewService} from '../services/crewService';
import {dmService} from '../services/dmService';
import {friendService} from '../services/friendService';
import {genreService} from '../services/genreService';
import {klipyAnalytics} from '../services/klipyService';
import {buildMemberKey, memberService} from '../services/memberService';
import {
  countUnreadGroupedNotifications,
  isOwnerRequestNotification,
  isSidebarTradeNotification,
  notificationService,
} from '../services/notificationService';
import {tradeService} from '../services/tradeService';
import {tradezService} from '../services/tradezService';
import {
  ALLOWED_REACTION_EMOJIS,
  DEFAULT_GENRES,
  UNDETERMINED_GENRE,
  type AuthProviderType,
  type CommentWithProfile,
  type CrewSummary,
  type FeedSortOption,
  type FeedViewMode,
  type KlipyMediaType,
  type MediaType,
  type MemberProfile,
  type NotificationRecord,
  type Profile,
  type ProfileSummary,
  type SiteAnnouncement,
  type Track,
  type TrackWithDetails,
} from '../types/database';

const CrewsView = lazy(() =>
  import('../components/crew/CrewsView').then((m) => ({default: m.CrewsView})),
);
const TradesView = lazy(() =>
  import('../components/trades/TradesView').then((m) => ({default: m.TradesView})),
);
const SirenBattlesView = lazy(() =>
  import('../components/sirens/SirenBattlesView').then((m) => ({
    default: m.SirenBattlesView,
  })),
);
const TermsView = lazy(() =>
  import('../components/legal/TermsView').then((m) => ({default: m.TermsView})),
);
const CreditsView = lazy(() =>
  import('../components/layout/CreditsView').then((m) => ({default: m.CreditsView})),
);
const NotificationsView = lazy(() =>
  import('../components/notifications/NotificationsView').then((m) => ({
    default: m.NotificationsView,
  })),
);
const OwnerHubView = lazy(() =>
  import('../components/owner/OwnerHubView').then((m) => ({default: m.OwnerHubView})),
);
const DropMediaModal = lazy(() =>
  import('../components/tradez/DropMediaModal').then((m) => ({
    default: m.DropMediaModal,
  })),
);
const EditTrackModal = lazy(() =>
  import('../components/tradez/EditTrackModal').then((m) => ({
    default: m.EditTrackModal,
  })),
);
const SuggestGenreModal = lazy(() =>
  import('../components/tradez/SuggestGenreModal').then((m) => ({
    default: m.SuggestGenreModal,
  })),
);
const TradeOfferModal = lazy(() =>
  import('../components/trades/TradeOfferModal').then((m) => ({
    default: m.TradeOfferModal,
  })),
);
const ModerationModal = lazy(() =>
  import('../components/profile/ModerationModal').then((m) => ({
    default: m.ModerationModal,
  })),
);
const SiteFeedbackModal = lazy(() =>
  import('../components/feedback/SiteFeedbackModal').then((m) => ({
    default: m.SiteFeedbackModal,
  })),
);
const SupportAftlozModal = lazy(() =>
  import('../components/support/SupportAftlozModal').then((m) => ({
    default: m.SupportAftlozModal,
  })),
);
const DirectMessagesView = lazy(() =>
  import('../components/dm/DirectMessagesView').then((m) => ({
    default: m.DirectMessagesView,
  })),
);
const ProfileView = lazy(() =>
  import('../components/profile/ProfileView').then((m) => ({
    default: m.ProfileView,
  })),
);
const PublicProfileView = lazy(() =>
  import('../components/profile/PublicProfileView').then((m) => ({
    default: m.PublicProfileView,
  })),
);
const SettingsView = lazy(() =>
  import('../components/settings/SettingsView').then((m) => ({
    default: m.SettingsView,
  })),
);
const QuickJumpModal = lazy(() =>
  import('../components/layout/QuickJumpModal').then((m) => ({
    default: m.QuickJumpModal,
  })),
);
const AudioTradezList = lazy(() =>
  import('../components/tradez/AudioTradezList').then((m) => ({
    default: m.AudioTradezList,
  })),
);
const FullPlayerModal = lazy(() =>
  import('../components/tradez/FullPlayerModal').then((m) => ({
    default: m.FullPlayerModal,
  })),
);
const SignInModal = lazy(() =>
  import('../components/auth/SignInModal').then((m) => ({
    default: m.SignInModal,
  })),
);

function getInitialFeedPageSize(): number {
  if (typeof window !== 'undefined' && window.innerWidth < 768) {
    return 6;
  }
  return 8;
}

interface TradezPageProps {
  user: User | null;
  session?: Session | null;
  sessionReady?: boolean;
  profile: Profile | null;
  route: AppRoute;
  authError?: string | null;
  onDismissAuthError?: () => void;
  onNavigate: (route: AppRoute) => void;
  onProfileUpdated: (profile: Profile) => void;
  onAccountDeleted: () => void;
  onSignOut: () => Promise<void>;
}

function LazyTabFallback() {
  return (
    <div className="flex min-h-[260px] items-center justify-center rounded-2xl border border-zinc-200/80 bg-white dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)]">
      <Loader2 className="aftloz-accent-text h-6 w-6 animate-spin" />
    </div>
  );
}

export function TradezPage({
  user,
  session,
  sessionReady = true,
  profile,
  route,
  authError,
  onDismissAuthError,
  onNavigate,
  onProfileUpdated,
  onAccountDeleted,
  onSignOut,
}: TradezPageProps) {
  const {showError, showSuccess} = useToast();
  const {activeTrackId, autoPlayNext, setAutoPlayNext, setTrackOrder} = useAudioPlayer();

  const [activeMediaTab, setActiveMediaTab] = useState<FeedMediaFilter>(
    route.kind === 'tradez' && route.mediaTab ? route.mediaTab : 'all',
  );
  const [feedPageSize, setFeedPageSize] = useState<number>(getInitialFeedPageSize);
  const [visibleLimit, setVisibleLimit] = useState<number>(getInitialFeedPageSize);
  const [tracks, setTracks] = useState<TrackWithDetails[]>([]);
  const [loadingFeed, setLoadingFeed] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [hasMoreByTab, setHasMoreByTab] = useState<
    Partial<Record<FeedMediaFilter, boolean>>
  >({
    all: false,
    audio: false,
    video: false,
  });
  const [mediaCounts, setMediaCounts] = useState<Record<MediaType, number>>({
    audio: 0,
    video: 0,
    youtube: 0,
    spotify: 0,
    tiktok: 0,
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedGenre, setSelectedGenre] = useState<string>('all');
  const [genresOpen, setGenresOpen] = useState(false);
  const [newGenreInput, setNewGenreInput] = useState('');
  const [submittingGenreRequest, setSubmittingGenreRequest] = useState(false);
  const [viewMode, setViewMode] = useState<FeedViewMode>(() => {
    if (typeof window === 'undefined') return 'grid';
    try {
      const stored = window.localStorage.getItem('aftloz_feed_view');
      return stored === 'compact' ? 'compact' : 'grid';
    } catch {
      return 'grid';
    }
  });
  const [sortBy, setSortBy] = useState<FeedSortOption>('newest');
  const [fullPlayerTrackId, setFullPlayerTrackId] = useState<string | null>(null);
  const [approvedGenres, setApprovedGenres] = useState<string[]>([...DEFAULT_GENRES]);
  const [dropModalOpen, setDropModalOpen] = useState(false);
  const [editingTrack, setEditingTrack] = useState<TrackWithDetails | null>(null);
  const [suggestingGenreTrack, setSuggestingGenreTrack] =
    useState<TrackWithDetails | null>(null);
  const [tradeTargetTrack, setTradeTargetTrack] = useState<TrackWithDetails | null>(
    null,
  );
  const [tradeTargetProfile, setTradeTargetProfile] = useState<ProfileSummary | null>(
    null,
  );
  const [moderationTarget, setModerationTarget] = useState<
    Profile | MemberProfile | (ProfileSummary & Partial<MemberProfile>) | null
  >(null);
  const [siteFeedbackOpen, setSiteFeedbackOpen] = useState(false);
  const [supportModalOpen, setSupportModalOpen] = useState(false);
  const [quickSearchOpen, setQuickSearchOpen] = useState(false);
  const [quickSearchCrews, setQuickSearchCrews] = useState<CrewSummary[]>([]);
  const [savedOnlyFilter, setSavedOnlyFilter] = useState(false);
  const [embedSubFilter, setEmbedSubFilter] = useState<'all' | 'youtube_video' | 'youtube_music' | 'youtube_playlist' | 'spotify_track' | 'spotify_playlist'>('all');
  const {savedIds, isSaved, pruneMissingIds} = useSavedTracks();
  const deepLinkHandledRef = useRef(false);

  const [desktopPanelOpen, setDesktopPanelOpen] = useState(true);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);
  const [rightRailTab, setRightRailTab] = useState<'members' | 'chat'>('members');
  const [inActiveTradeRoom, setInActiveTradeRoom] = useState(false);

  const savedDesktopSidebarRef = useRef<boolean | null>(null);
  const savedMembersSidebarRef = useRef<boolean | null>(null);
  const prevInTradeRoomRef = useRef(false);

  useEffect(() => {
    if (route.kind !== 'trades' && inActiveTradeRoom) {
      setInActiveTradeRoom(false);
    }
  }, [route.kind, inActiveTradeRoom]);

  const isInsideActiveTradeRoom = route.kind === 'trades' && inActiveTradeRoom;

  useEffect(() => {
    const wasInRoom = prevInTradeRoomRef.current;
    if (isInsideActiveTradeRoom && !wasInRoom) {
      savedDesktopSidebarRef.current = desktopPanelOpen;
      savedMembersSidebarRef.current = membersOpen;
      setDesktopPanelOpen(false);
      setMembersOpen(false);
    } else if (!isInsideActiveTradeRoom && wasInRoom) {
      if (savedDesktopSidebarRef.current !== null) {
        setDesktopPanelOpen(savedDesktopSidebarRef.current);
        savedDesktopSidebarRef.current = null;
      }
      if (savedMembersSidebarRef.current !== null) {
        setMembersOpen(savedMembersSidebarRef.current);
        savedMembersSidebarRef.current = null;
      }
    }
    prevInTradeRoomRef.current = isInsideActiveTradeRoom;
  }, [isInsideActiveTradeRoom, desktopPanelOpen, membersOpen]);

  const [signInModalOpen, setSignInModalOpen] = useState(false);
  const [signInReason, setSignInReason] = useState<string | null>(null);

  // Community state: Members, Online Presence, Notifications, Trades, Owner Queue, DMs, Highlight
  const [members, setMembers] = useState<MemberProfile[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(true);
  const [onlineKeys, setOnlineKeys] = useState<Set<string>>(() => new Set());
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [ownerRequestsPendingCount, setOwnerRequestsPendingCount] = useState(0);
  const [unreadDmsCount, setUnreadDmsCount] = useState(0);
  const [incomingTradesCount, setIncomingTradesCount] = useState(0);
  const [ongoingDisputesCount, setOngoingDisputesCount] = useState(0);
  const [dmPartner, setDmPartner] = useState<ProfileSummary | null>(null);
  const [initialTradeRoomId, setInitialTradeRoomId] = useState<string | null>(null);
  const [highlightedTrackId, setHighlightedTrackId] = useState<string | null>(null);
  const [expandCommentsTrackId, setExpandCommentsTrackId] = useState<string | null>(null);
  const [timeoutNowMs, setTimeoutNowMs] = useState(() => Date.now());
  const [activeAnnouncement, setActiveAnnouncement] = useState<SiteAnnouncement | null>(null);
  const [dismissedAnnouncementId, setDismissedAnnouncementId] = useState<string | null>(null);
  const [ownerTypingState, setOwnerTypingState] = useState<OwnerTypingState>({
    isTyping: false,
  });

  const tracksRef = useRef<TrackWithDetails[]>([]);
  tracksRef.current = tracks;
  const loadedTabsRef = useRef<Set<FeedMediaFilter>>(new Set());
  const ignoreNotifRealtimeUntilRef = useRef(0);
  const genreDropdownRef = useRef<HTMLDivElement | null>(null);

  const activeProvider: AuthProviderType | null = useMemo(
    () => (user ? authService.getAuthIdentity(user).provider : null),
    [user],
  );

  const myMemberKey = useMemo(
    () => (user && activeProvider ? buildMemberKey(user.id, activeProvider) : null),
    [user, activeProvider],
  );

  const userNotifications = useMemo(
    () =>
      notifications.filter(
        (n) => !isOwnerRequestNotification(n) && !isSidebarTradeNotification(n),
      ),
    [notifications],
  );

  const ownerRequestAlerts = useMemo(
    () => notifications.filter((n) => isOwnerRequestNotification(n)),
    [notifications],
  );

  const unreadNotificationsCount = useMemo(
    () => countUnreadGroupedNotifications(userNotifications),
    [userNotifications],
  );

  const unreadOwnerAlertsCount = useMemo(
    () => ownerRequestAlerts.filter((n) => !n.is_read).length,
    [ownerRequestAlerts],
  );

  const ownerPendingCount = ownerRequestsPendingCount + unreadOwnerAlertsCount;

  const timeoutInfo = useMemo(() => {
    void timeoutNowMs;
    return isProfileTimedOut(profile);
  }, [profile, timeoutNowMs]);

  useEffect(() => {
    if (!timeoutInfo.timedOut) return;
    const timer = window.setInterval(() => setTimeoutNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [timeoutInfo.timedOut]);

  const timeoutRemainingLabel = useMemo(() => {
    if (!timeoutInfo.timedOut || !timeoutInfo.until) return null;
    const msLeft = Math.max(0, new Date(timeoutInfo.until).getTime() - timeoutNowMs);
    const totalSecs = Math.ceil(msLeft / 1000);
    const mins = Math.floor(totalSecs / 60);
    const secs = totalSecs % 60;
    if (mins >= 60) {
      const hrs = Math.floor(mins / 60);
      const remMins = mins % 60;
      return `${hrs}h ${remMins}m`;
    }
    return `${mins}m ${String(secs).padStart(2, '0')}s`;
  }, [timeoutInfo, timeoutNowMs]);

  const openSignInModal = useCallback((reason?: string) => {
    setSignInReason(reason ?? null);
    setSignInModalOpen(true);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const tradeId = params.get('trade') || params.get('duel');
    if (tradeId) {
      setInitialTradeRoomId(tradeId);
      params.delete('trade');
      params.delete('duel');
      const qs = params.toString();
      window.history.replaceState(
        {},
        '',
        `${window.location.pathname}${qs ? `?${qs}` : ''}`,
      );
      onNavigate({kind: 'trades', initialSubTab: 'trades'});
    }
  }, [onNavigate]);

  useEffect(() => {
    if (route.kind === 'tradez' && route.mediaTab) {
      setActiveMediaTab(route.mediaTab);
    }
  }, [route]);

  const {toggleReaction, shouldIgnoreRealtimeReaction} = useDebouncedReactions({
    userId: user?.id ?? null,
    provider: activeProvider,
    isOwnerActor: profile?.is_owner === true,
    tracksRef,
    setTracks,
    onRequireSignIn: openSignInModal,
    onError: showError,
  });

  const achievementTimerRef = useRef<number | null>(null);

  const checkOwnAchievementUnlocks = useCallback(
    async (overrides?: Partial<AchievementStats>) => {
      if (!user || !profile || !activeProvider) return;
      try {
        const hasSocialLinks = Boolean(
          isSafeHttpUrl(profile.youtube_url) ||
            isSafeHttpUrl(profile.tiktok_url) ||
            isSafeHttpUrl(profile.instagram_url) ||
            profile.discord_handle?.trim() ||
            profile.roblox_url?.trim(),
        );
        const stats = await achievementService.fetchProfileAchievementStats(
          user.id,
          activeProvider,
          {
            successful_trades_count: profile.successful_trades_count ?? 0,
            has_crew: Boolean(profile.crew_id || profile.crew),
            has_social_links: hasSocialLinks,
            ...overrides,
          },
        );
        achievementService.syncUnlockToasts(user.id, activeProvider, stats, (ach) => {
          playRewardSound('achievement');
          showSuccess(
            'Achievement Unlocked!',
            `${ach.emoji} ${ach.title} — ${ach.description}`,
          );
        });
      } catch {
        // Non-fatal
      }
    },
    [user, profile, activeProvider, showSuccess],
  );

  useEffect(() => {
    if (!user || !profile || !activeProvider) return;
    void checkOwnAchievementUnlocks();
  }, [
    user,
    activeProvider,
    profile?.id,
    profile?.successful_trades_count,
    profile?.crew_id,
    profile?.youtube_url,
    profile?.tiktok_url,
    profile?.instagram_url,
    profile?.discord_handle,
    profile?.roblox_url,
    checkOwnAchievementUnlocks,
  ]);

  useEffect(() => {
    return () => {
      if (achievementTimerRef.current !== null) {
        window.clearTimeout(achievementTimerRef.current);
      }
    };
  }, []);

  const handleToggleReaction = useCallback(
    (trackId: string, emoji: (typeof ALLOWED_REACTION_EMOJIS)[number]) => {
      if (timeoutInfo.timedOut) {
        showError('Timed out', 'You are currently muted from reacting.');
        return;
      }
      toggleReaction(trackId, emoji);
      klipyAnalytics.trackEngagement('reaction', {trackId, emoji});
      if (!user || !profile || !activeProvider) return;
      if (achievementTimerRef.current !== null) {
        window.clearTimeout(achievementTimerRef.current);
      }
      achievementTimerRef.current = window.setTimeout(() => {
        void checkOwnAchievementUnlocks();
      }, 950);
    },
    [
      timeoutInfo.timedOut,
      showError,
      toggleReaction,
      user,
      profile,
      activeProvider,
      checkOwnAchievementUnlocks,
    ],
  );

  useEffect(() => {
    if (authError && !user) {
      setSignInReason(null);
      setSignInModalOpen(true);
    }
  }, [authError, user]);

  useEffect(() => {
    if (!user && route.kind === 'profile') {
      setSignInReason('Sign in with Discord or Google to view and edit your profile.');
      setSignInModalOpen(true);
    }
  }, [user, route.kind]);

  // Clear all signed-in / owner badges, modals, and protected routes immediately on sign-out
  useEffect(() => {
    if (!user) {
      setOwnerRequestsPendingCount(0);
      setNotifications([]);
      setUnreadDmsCount(0);
      setIncomingTradesCount(0);
      setOngoingDisputesCount(0);
      setDmPartner(null);
      setModerationTarget(null);
      setDropModalOpen(false);
      setEditingTrack(null);
      setSuggestingGenreTrack(null);
      setTradeTargetTrack(null);
      setSiteFeedbackOpen(false);
    }
  }, [user]);

  useEffect(() => {
    if (route.kind === 'owner' && (!user || (profile && profile.is_owner !== true))) {
      onNavigate({kind: 'home'});
    }
  }, [route.kind, user, profile, onNavigate]);

  // Reset loaded tab cache when signed-in identity changes so reactedByMe recalculates
  useEffect(() => {
    loadedTabsRef.current.clear();
  }, [user?.id, activeProvider]);

  // Fetch members directory + subscribe to real-time Supabase Presence ("online-users")
  const loadMembers = useCallback(async () => {
    try {
      const list = await memberService.fetchAllMembers();
      setMembers(list);
    } finally {
      setLoadingMembers(false);
    }
  }, []);

  const hasLoadedMembersRef = useRef(false);
  const lastOwnProfileSigRef = useRef<string | null>(null);

  useEffect(() => {
    if (!hasLoadedMembersRef.current) {
      hasLoadedMembersRef.current = true;
      void loadMembers();
      return;
    }

    if (!profile?.id) {
      lastOwnProfileSigRef.current = null;
      return;
    }

    const nextSig = `${profile.id}:${profile.provider}:${profile.username ?? ''}:${profile.display_name ?? ''}:${profile.avatar_url ?? ''}:${profile.is_owner === true}`;
    if (lastOwnProfileSigRef.current === nextSig) return;

    const wasInitialHydration = lastOwnProfileSigRef.current === null;
    lastOwnProfileSigRef.current = nextSig;

    if (wasInitialHydration) {
      setMembers((prev) => {
        if (prev.length === 0) return prev;
        const idx = prev.findIndex(
          (m) => m.id === profile.id && m.provider === profile.provider,
        );
        if (idx === -1) return prev;
        const updated = [...prev];
        updated[idx] = {
          ...updated[idx],
          username: profile.username,
          display_name: profile.display_name,
          avatar_url: profile.avatar_url,
          is_owner: profile.is_owner,
        };
        return updated;
      });
      return;
    }

    void loadMembers();
  }, [
    loadMembers,
    profile?.id,
    profile?.provider,
    profile?.username,
    profile?.display_name,
    profile?.avatar_url,
    profile?.is_owner,
  ]);

  useEffect(() => {
    const unsubPresence = memberService.subscribeToOnlinePresence(
      myMemberKey,
      setOnlineKeys,
    );
    return unsubPresence;
  }, [myMemberKey]);

  const loadApprovedGenres = useCallback(async () => {
    try {
      const list = await genreService.fetchApprovedGenres();
      setApprovedGenres(list);
    } catch {
      // Keep default genre fallback
    }
  }, []);

  const refreshOwnerPendingCounts = useCallback(async () => {
    if (profile?.is_owner !== true) {
      setOwnerRequestsPendingCount(0);
      return;
    }
    try {
      const [crews, edits, gReqs, gSugs, disputes] = await Promise.all([
        crewService.fetchCrewRequests().catch(() => []),
        crewService.fetchCrewEditRequests().catch(() => []),
        genreService.fetchGenreRequests().catch(() => []),
        genreService.fetchGenreSuggestions().catch(() => []),
        tradeService.fetchDisputedTradeRoomsForOwner().catch(() => []),
      ]);
      const pendingTotal =
        crews.filter((c) => c.status === 'pending').length +
        edits.filter((e) => e.status === 'pending').length +
        gReqs.filter((g) => g.status === 'pending').length +
        gSugs.filter((s) => s.status === 'pending').length +
        disputes.length;
      setOwnerRequestsPendingCount(pendingTotal);
    } catch {
      // Non-fatal
    }
  }, [profile?.is_owner]);

  useEffect(() => {
    void loadApprovedGenres();
    const unsubGenres = genreService.subscribeToGenresRealtime(() => {
      void loadApprovedGenres();
    });
    return () => {
      unsubGenres();
    };
  }, [loadApprovedGenres]);

  useEffect(() => {
    if (profile?.is_owner !== true) {
      setOwnerRequestsPendingCount(0);
      return;
    }
    void refreshOwnerPendingCounts();
    const unsubGenres = genreService.subscribeToGenresRealtime(() => {
      void refreshOwnerPendingCounts();
    });
    const unsubCrews = crewService.subscribeToCrewRequests(() => {
      void refreshOwnerPendingCounts();
    });
    return () => {
      unsubGenres();
      unsubCrews();
    };
  }, [profile?.is_owner, refreshOwnerPendingCounts]);

  useEffect(() => {
    const syncAnnouncement = () => {
      void announcementService
        .fetchActiveAnnouncement()
        .then((next) => setActiveAnnouncement(next))
        .catch(() => undefined);
    };
    syncAnnouncement();
    const unsubAnnouncements = announcementService.subscribeToAnnouncementRealtime(() => {
      syncAnnouncement();
    });
    const unsubOwnerTyping = announcementService.subscribeToOwnerTyping(
      setOwnerTypingState,
    );
    return () => {
      unsubAnnouncements();
      unsubOwnerTyping();
    };
  }, []);

  useEffect(() => {
    if (!genresOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        genreDropdownRef.current &&
        !genreDropdownRef.current.contains(e.target as Node)
      ) {
        setGenresOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setGenresOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [genresOpen]);

  const navigateToProfile = useCallback(
    (username: string) => {
      onNavigate({kind: 'public-profile', username});
    },
    [onNavigate],
  );

  const handleOpenDrop = useCallback(() => {
    if (!user) {
      openSignInModal('Sign in with Discord or Google to drop an audio or video demo.');
      return;
    }
    if (timeoutInfo.timedOut) {
      showError('Timed out', 'You are currently muted and cannot drop demos.');
      return;
    }
    setDropModalOpen(true);
  }, [user, timeoutInfo.timedOut, openSignInModal, showError]);

  const handleOpenOwnProfile = useCallback(() => {
    if (!user) {
      openSignInModal('Sign in with Discord or Google to open your profile.');
      return;
    }
    if (profile?.username) {
      onNavigate({kind: 'public-profile', username: profile.username});
      return;
    }
    onNavigate({kind: 'profile'});
  }, [user, profile?.username, onNavigate, openSignInModal]);

  const handleOpenDMInbox = useCallback(() => {
    if (!user) {
      openSignInModal('Sign in with Discord or Google to send direct messages.');
      return;
    }
    setDmPartner(null);
    onNavigate({kind: 'messages'});
  }, [user, onNavigate, openSignInModal]);

  const handleOpenDMWithProfile = useCallback(
    (target: ProfileSummary) => {
      if (!user) {
        openSignInModal('Sign in with Discord or Google to send direct messages.');
        return;
      }
      setDmPartner(target);
      onNavigate({kind: 'messages'});
    },
    [user, onNavigate, openSignInModal],
  );

  const handleSelectMediaFilter = useCallback(
    (tab: FeedMediaFilter) => {
      setSavedOnlyFilter(false);
      setEmbedSubFilter('all');
      setActiveMediaTab(tab);
      klipyAnalytics.trackPageView(`feed:${tab}`);
      onNavigate({kind: 'tradez', mediaTab: tab});
    },
    [onNavigate],
  );

  const handleSelectChannel = useCallback(
    (channel: SidebarChannel) => {
      if (channel === 'home') {
        onNavigate({kind: 'home'});
      } else if (channel === 'demos') {
        setActiveMediaTab('all');
        onNavigate({kind: 'tradez', mediaTab: 'all'});
      } else if (channel === 'trades') {
        onNavigate({kind: 'trades', initialSubTab: 'trades'});
      } else if (channel === 'sirens') {
        onNavigate({kind: 'sirens'});
      } else if (channel === 'crews') {
        onNavigate({kind: 'crews'});
      } else if (channel === 'notifications') {
        onNavigate({kind: 'notifications'});
      } else if (channel === 'messages') {
        handleOpenDMInbox();
      } else if (channel === 'owner') {
        onNavigate({kind: 'owner'});
      } else if (channel === 'profile') {
        handleOpenOwnProfile();
      } else if (channel === 'settings') {
        onNavigate({kind: 'settings'});
      }
    },
    [handleOpenDMInbox, handleOpenOwnProfile, onNavigate],
  );

  useEffect(() => {
    const syncPageSize = () => {
      const next = getInitialFeedPageSize();
      setFeedPageSize(next);
    };
    window.addEventListener('resize', syncPageSize);
    return () => window.removeEventListener('resize', syncPageSize);
  }, []);

  useEffect(() => {
    setVisibleLimit(feedPageSize);
  }, [activeMediaTab, feedPageSize]);

  const loadFeed = useCallback(
    async (tab: FeedMediaFilter, isManualRefresh = false) => {
      if (isManualRefresh) setRefreshing(true);
      else setLoadingFeed(true);
      setFeedError(null);

      try {
        const page = await tradezService.fetchTracksFeedPage({
          currentUserId: user?.id ?? null,
          currentProvider: activeProvider,
          mediaType: tab,
          limit: feedPageSize,
          offset: 0,
        });

        loadedTabsRef.current.add(tab);
        setTracks((prev) => {
          if (tab === 'all') {
            return page.tracks;
          }
          const otherTabTracks = prev.filter((t) => t.media_type !== tab);
          const merged = [...page.tracks, ...otherTabTracks];
          merged.sort(
            (a, b) =>
              new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
          );
          return merged;
        });
        setHasMoreByTab((prev) => ({...prev, [tab]: page.hasMore}));

        if (tab === 'all' && !page.hasMore) {
          const nextCounts: Record<MediaType, number> = {
            audio: 0,
            video: 0,
            youtube: 0,
            spotify: 0,
            tiktok: 0,
          };
          for (const t of page.tracks) {
            nextCounts[t.media_type] = (nextCounts[t.media_type] ?? 0) + 1;
          }
          setMediaCounts(nextCounts);
        } else {
          void tradezService
            .fetchMediaCounts()
            .then((remoteCounts) => {
              if (remoteCounts) {
                setMediaCounts((prev) => ({
                  ...prev,
                  audio: remoteCounts.audio,
                  video: remoteCounts.video,
                }));
              }
            })
            .catch(() => undefined);
        }
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to load Live Feed.';
        setFeedError(msg);
        if (isManualRefresh) showError('Could not load Live Feed', msg);
      } finally {
        setLoadingFeed(false);
        setRefreshing(false);
      }
    },
    [user?.id, activeProvider, feedPageSize, showError],
  );

  useEffect(() => {
    if (!sessionReady) return;
    if (!loadedTabsRef.current.has(activeMediaTab)) {
      void loadFeed(activeMediaTab, false);
    }
  }, [sessionReady, activeMediaTab, loadFeed, user?.id, activeProvider]);

  const handleLoadMore = useCallback(async () => {
    if (loadingMore) return;

    const nextLimit = visibleLimit + feedPageSize;
    setVisibleLimit(nextLimit);
    const matchingLoadedCount = tracksRef.current.filter((t) =>
      activeMediaTab === 'all' ? true : t.media_type === activeMediaTab,
    ).length;
    if (matchingLoadedCount >= nextLimit || !hasMoreByTab[activeMediaTab]) {
      return;
    }

    setLoadingMore(true);
    const offset =
      activeMediaTab === 'all'
        ? tracksRef.current.length
        : tracksRef.current.filter((t) => t.media_type === activeMediaTab).length;

    try {
      const page = await tradezService.fetchTracksFeedPage({
        currentUserId: user?.id ?? null,
        currentProvider: activeProvider,
        mediaType: activeMediaTab,
        limit: feedPageSize,
        offset,
      });

      setTracks((prev) => {
        const existingIds = new Set(prev.map((t) => t.id));
        const additions = page.tracks.filter((t) => !existingIds.has(t.id));
        return [...prev, ...additions];
      });
      setHasMoreByTab((prev) => ({...prev, [activeMediaTab]: page.hasMore}));
    } catch (err) {
      showError('Could not load more posts', err);
    } finally {
      setLoadingMore(false);
    }
  }, [
    loadingMore,
    visibleLimit,
    hasMoreByTab,
    activeMediaTab,
    user?.id,
    activeProvider,
    feedPageSize,
    showError,
  ]);

  // Persist feed layout preference (grid | compact)
  useEffect(() => {
    try {
      window.localStorage.setItem('aftloz_feed_view', viewMode);
    } catch {
      // Ignore storage errors
    }
  }, [viewMode]);

  // Live optimistic play count updates from anti-spam session counter
  useEffect(() => {
    return subscribeTrackPlayIncrement(({trackId, playsCount}) => {
      setTracks((prev) =>
        prev.map((t) => {
          if (t.id !== trackId) return t;
          const nextPlays =
            typeof playsCount === 'number' && Number.isFinite(playsCount)
              ? playsCount
              : Number(t.plays_count ?? 0) + 1;
          return {...t, plays_count: nextPlays};
        }),
      );
    });
  }, []);

  // Live Supabase Realtime updates for tracks, reactions, and comments
  useEffect(() => {
    const unsubTradez = tradezService.subscribeToTradezRealtime({
      onTrackInsert: (trackId) => {
        if (tracksRef.current.some((t) => t.id === trackId)) return;
        void tradezService
          .fetchTrackById(trackId, user?.id ?? null, activeProvider)
          .then((fetched) => {
            if (!fetched) return;
            setTracks((prev) =>
              prev.some((t) => t.id === fetched.id) ? prev : [fetched, ...prev],
            );
            setMediaCounts((prev) => ({
              ...prev,
              [fetched.media_type]: prev[fetched.media_type] + 1,
            }));
          })
          .catch(() => undefined);
      },
      onTrackUpdate: (partial) => {
        if (partial.is_hidden) {
          setTracks((prev) => prev.filter((t) => t.id !== partial.id));
          return;
        }
        setTracks((prev) =>
          prev.map((t) =>
            t.id === partial.id
              ? {...t, ...partial, genre: partial.genre ?? t.genre}
              : t,
          ),
        );
      },
      onTrackDelete: (trackId) => {
        const existing = tracksRef.current.find((t) => t.id === trackId);
        setTracks((prev) => prev.filter((t) => t.id !== trackId));
        if (existing) {
          setMediaCounts((prev) => ({
            ...prev,
            [existing.media_type]: Math.max(0, prev[existing.media_type] - 1),
          }));
        }
      },
      onReactionChange: (trackId) => {
        if (!trackId) return;
        if (shouldIgnoreRealtimeReaction(trackId)) return;
        if (!tracksRef.current.some((t) => t.id === trackId)) return;
        void tradezService
          .fetchTrackReactions(trackId, user?.id ?? null, activeProvider)
          .then((freshReactions) => {
            if (!freshReactions || shouldIgnoreRealtimeReaction(trackId)) return;
            setTracks((prev) =>
              prev.map((t) =>
                t.id === trackId ? {...t, reactions: freshReactions} : t,
              ),
            );
          })
          .catch(() => undefined);
      },
      onCommentInsert: (commentId, trackId) => {
        const target = tracksRef.current.find((t) => t.id === trackId);
        if (target?.comments.some((c) => c.id === commentId)) return;
        void tradezService
          .fetchCommentById(commentId)
          .then((fetchedComment) => {
            if (!fetchedComment) return;
            setTracks((prev) =>
              prev.map((t) => {
                if (t.id !== trackId) return t;
                if (t.comments.some((c) => c.id === fetchedComment.id)) return t;
                const parent = fetchedComment.parent_id
                  ? t.comments.find((c) => c.id === fetchedComment.parent_id)
                  : null;
                const enriched: CommentWithProfile = {
                  ...fetchedComment,
                  reply_to_username:
                    fetchedComment.reply_to_username ?? parent?.profile?.username ?? null,
                };
                return {...t, comments: [...t.comments, enriched]};
              }),
            );
          })
          .catch(() => undefined);
      },
      onCommentDelete: (commentId, trackId) => {
        setTracks((prev) =>
          prev.map((t) => {
            if (trackId && t.id !== trackId) return t;
            if (!t.comments.some((c) => c.id === commentId)) return t;
            return {
              ...t,
              comments: t.comments.filter((c) => c.id !== commentId),
            };
          }),
        );
      },
    });

    return unsubTradez;
  }, [user?.id, activeProvider, shouldIgnoreRealtimeReaction]);

  // Load notifications & DM unread counts + realtime subscriptions
  const refreshNotifications = useCallback(async () => {
    if (!user || !activeProvider) {
      setNotifications([]);
      return;
    }
    try {
      const list = await notificationService.fetchNotifications(
        user.id,
        activeProvider,
      );
      setNotifications(list);
    } catch {
      // Non-fatal if tables aren't migrated yet
    }
  }, [user, activeProvider]);

  const refreshUnreadDms = useCallback(async () => {
    if (!user || !activeProvider) {
      setUnreadDmsCount(0);
      return;
    }
    try {
      const count = await dmService.fetchUnreadCount(user.id, activeProvider);
      setUnreadDmsCount(count);
    } catch {
      // Non-fatal
    }
  }, [user, activeProvider]);

  const refreshIncomingTrades = useCallback(async () => {
    if (!user || !activeProvider) {
      setIncomingTradesCount(0);
      setOngoingDisputesCount(0);
      return;
    }
    try {
      const [offers, rooms] = await Promise.all([
        tradeService.fetchTradesForUser(user.id, activeProvider),
        tradeService.fetchTradeRoomsForUser(user.id, activeProvider),
      ]);
      const pendingIncoming = offers.filter(
        (o) =>
          o.status === 'pending' &&
          o.recipient_id === user.id &&
          o.recipient_provider === activeProvider,
      ).length;
      const disputedRooms = rooms.filter(
        (r) =>
          r.status === 'active' &&
          Boolean(r.disputed_by_id || r.verify_reported_by),
      ).length;
      setIncomingTradesCount(pendingIncoming);
      setOngoingDisputesCount(disputedRooms);
    } catch {
      // Non-fatal
    }
  }, [user, activeProvider]);

  useEffect(() => {
    if (!user || !activeProvider) {
      setNotifications([]);
      setUnreadDmsCount(0);
      setIncomingTradesCount(0);
      setOngoingDisputesCount(0);
      return;
    }

    void refreshNotifications();
    void refreshUnreadDms();
    void refreshIncomingTrades();

    const unsubNotif = notificationService.subscribeToNotifications(
      user.id,
      activeProvider,
      () => {
        if (Date.now() < ignoreNotifRealtimeUntilRef.current) return;
        void refreshNotifications();
      },
    );

    const unsubDm = dmService.subscribeToMessages(user.id, {
      onInsert: () => void refreshUnreadDms(),
      onUpdate: () => void refreshUnreadDms(),
      onDelete: () => void refreshUnreadDms(),
    });

    const unsubTrades = tradeService.subscribeToTradesRealtime(
      user.id,
      activeProvider,
      () => void refreshIncomingTrades(),
    );

    const pollInterval = window.setInterval(() => {
      if (Date.now() >= ignoreNotifRealtimeUntilRef.current) {
        void refreshNotifications();
      }
      void refreshUnreadDms();
      void refreshIncomingTrades();
    }, 25000);

    return () => {
      unsubNotif();
      unsubDm();
      unsubTrades();
      window.clearInterval(pollInterval);
    };
  }, [
    user,
    activeProvider,
    refreshNotifications,
    refreshUnreadDms,
    refreshIncomingTrades,
  ]);

  const handleMarkNotificationRead = async (id: string) => {
    ignoreNotifRealtimeUntilRef.current = Date.now() + 2500;
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? {...n, is_read: true} : n)),
    );
    await notificationService.markAsRead(id);
  };

  const handleMarkManyNotificationsRead = async (ids: string[]) => {
    if (ids.length === 0) return;
    ignoreNotifRealtimeUntilRef.current = Date.now() + 2500;
    const idSet = new Set(ids);
    setNotifications((prev) =>
      prev.map((n) => (idSet.has(n.id) ? {...n, is_read: true} : n)),
    );
    await notificationService.markManyAsRead(ids);
  };

  const handleMarkAllNotificationsRead = async () => {
    if (!user || !activeProvider) return;
    const ids = userNotifications.filter((n) => !n.is_read).map((n) => n.id);
    if (ids.length === 0) return;
    const prevList = notifications;
    const idSet = new Set(ids);
    ignoreNotifRealtimeUntilRef.current = Date.now() + 2500;
    setNotifications((prev) =>
      prev.map((n) => (idSet.has(n.id) ? {...n, is_read: true} : n)),
    );
    try {
      await notificationService.markManyAsRead(ids);
    } catch (err) {
      setNotifications(prevList);
      showError('Could not mark notifications read', err);
    }
  };

  const handleMarkAllOwnerAlertsRead = async () => {
    if (!user || !activeProvider) return;
    const ids = ownerRequestAlerts.filter((n) => !n.is_read).map((n) => n.id);
    if (ids.length === 0) return;
    const prevList = notifications;
    const idSet = new Set(ids);
    ignoreNotifRealtimeUntilRef.current = Date.now() + 2500;
    setNotifications((prev) =>
      prev.map((n) => (idSet.has(n.id) ? {...n, is_read: true} : n)),
    );
    try {
      await notificationService.markManyAsRead(ids);
    } catch (err) {
      setNotifications(prevList);
      showError('Could not mark alerts read', err);
    }
  };

  const handleDeleteNotification = async (id: string) => {
    const prevList = notifications;
    ignoreNotifRealtimeUntilRef.current = Date.now() + 2500;
    setNotifications((prev) => prev.filter((n) => n.id !== id));
    try {
      await notificationService.deleteNotification(id);
    } catch (err) {
      setNotifications(prevList);
      showError('Could not delete notification', err);
    }
  };

  const handleDeleteManyNotifications = async (ids: string[]) => {
    if (ids.length === 0) return;
    const prevList = notifications;
    const idSet = new Set(ids);
    ignoreNotifRealtimeUntilRef.current = Date.now() + 2500;
    setNotifications((prev) => prev.filter((n) => !idSet.has(n.id)));
    try {
      await notificationService.deleteManyNotifications(ids);
    } catch (err) {
      setNotifications(prevList);
      showError('Could not delete notifications', err);
    }
  };

  const handleDeleteAllUserNotifications = async () => {
    if (!user || !activeProvider) return;
    const ids = userNotifications.map((n) => n.id);
    if (ids.length === 0) return;
    const prevList = notifications;
    const idSet = new Set(ids);
    ignoreNotifRealtimeUntilRef.current = Date.now() + 2500;
    setNotifications((prev) => prev.filter((n) => !idSet.has(n.id)));
    try {
      await notificationService.deleteManyNotifications(ids);
      showSuccess('Notifications cleared');
    } catch (err) {
      setNotifications(prevList);
      showError('Could not delete notifications', err);
    }
  };

  const handleDeleteAllOwnerAlerts = async () => {
    if (!user || !activeProvider) return;
    const ids = ownerRequestAlerts.map((n) => n.id);
    if (ids.length === 0) return;
    const prevList = notifications;
    const idSet = new Set(ids);
    ignoreNotifRealtimeUntilRef.current = Date.now() + 2500;
    setNotifications((prev) => prev.filter((n) => !idSet.has(n.id)));
    try {
      await notificationService.deleteManyNotifications(ids);
      showSuccess('Owner alerts cleared');
    } catch (err) {
      setNotifications(prevList);
      showError('Could not delete alerts', err);
    }
  };

  const handleAcceptFriendNotification = async (n: NotificationRecord) => {
    if (!user || !activeProvider || !n.friendship_id) return;
    try {
      await friendService.acceptFriendRequest(
        n.friendship_id,
        user.id,
        activeProvider,
        n.actor_id,
        n.actor_provider,
      );
      await handleMarkNotificationRead(n.id);
      showSuccess(
        'Friend accepted',
        n.actorProfile?.username ? `@${n.actorProfile.username}` : undefined,
      );
    } catch (err) {
      showError('Could not accept friend request', err);
      throw err;
    }
  };

  const handleDeclineFriendNotification = async (n: NotificationRecord) => {
    if (!n.friendship_id) return;
    try {
      await friendService.removeOrDeclineFriendship(n.friendship_id);
      await handleMarkNotificationRead(n.id);
      showSuccess('Friend request declined');
    } catch (err) {
      showError('Could not decline request', err);
    }
  };

  const jumpToTrack = useCallback(
    (targetTrackId: string, mediaTypeHint?: MediaType) => {
      const foundTrack = tracksRef.current.find((t) => t.id === targetTrackId);
      const targetMedia: MediaType =
        foundTrack?.media_type ?? mediaTypeHint ?? 'audio';

      if (!foundTrack) {
        void tradezService
          .fetchTrackById(targetTrackId, user?.id ?? null, activeProvider)
          .then((fetched) => {
            if (!fetched) return;
            setTracks((prev) =>
              prev.some((t) => t.id === fetched.id) ? prev : [...prev, fetched],
            );
          })
          .catch(() => undefined);
      }

      setActiveMediaTab(
        foundTrack ? foundTrack.media_type : mediaTypeHint ? mediaTypeHint : 'all',
      );
      setSelectedGenre('all');
      onNavigate({
        kind: 'tradez',
        mediaTab: foundTrack ? foundTrack.media_type : (mediaTypeHint ?? 'all'),
      });
      setHighlightedTrackId(targetTrackId);

      window.setTimeout(() => {
        const el = document.getElementById(`track-${targetTrackId}`);
        el?.scrollIntoView({behavior: 'smooth', block: 'center'});
      }, 240);

      window.setTimeout(() => {
        setHighlightedTrackId((curr) => (curr === targetTrackId ? null : curr));
      }, 4200);
    },
    [user?.id, activeProvider, onNavigate],
  );

  // Cmd/Ctrl+K quick search palette
  useEffect(() => {
    const onShortcut = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setQuickSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onShortcut);
    return () => window.removeEventListener('keydown', onShortcut);
  }, []);

  // Lazily fetch approved crews list once when QuickJump opens
  useEffect(() => {
    if (!quickSearchOpen || quickSearchCrews.length > 0) return;
    void crewService
      .fetchApprovedCrewsList()
      .then((list) => setQuickSearchCrews(list))
      .catch(() => undefined);
  }, [quickSearchOpen, quickSearchCrews.length]);

  // Honor shareable ?track=<id> deep-links on initial load
  useEffect(() => {
    if (deepLinkHandledRef.current || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const trackId = params.get('track')?.trim();
    if (!trackId) return;
    deepLinkHandledRef.current = true;
    const cleanUrl = `${window.location.pathname}`;
    window.history.replaceState(null, '', cleanUrl);
    jumpToTrack(trackId);
  }, [jumpToTrack]);

  const handleSelectNotification = (n: NotificationRecord) => {
    if (isOwnerRequestNotification(n) && profile?.is_owner === true) {
      onNavigate({kind: 'owner'});
      return;
    }

    if (
      n.type === 'friend_request' ||
      n.type === 'friend_accepted' ||
      n.type === 'friend_accept'
    ) {
      if (n.actorProfile?.username) {
        navigateToProfile(n.actorProfile.username);
      } else {
        handleOpenOwnProfile();
      }
      return;
    }

    if (
      n.type === 'trade_offer' ||
      n.type === 'trade_accepted' ||
      n.type === 'trade_declined' ||
      n.type === 'trade_duel_started' ||
      n.type === 'trade_duel_offer' ||
      n.type === 'trade_duel_completed' ||
      n.type === 'trade_fake_report'
    ) {
      setInitialTradeRoomId(n.metadata?.tradeRoomId ?? null);
      onNavigate({kind: 'trades', initialSubTab: 'trades'});
      return;
    }

    if (
      n.type === 'crew_request' ||
      n.type === 'crew_approved' ||
      n.type === 'crew_rejected' ||
      n.type === 'crew_status' ||
      n.type === 'crew_edit'
    ) {
      onNavigate({kind: 'crews'});
      return;
    }

    if (n.track_id) {
      if (
        n.type === 'comment' ||
        n.type === 'reply' ||
        n.type === 'comment_like'
      ) {
        setExpandCommentsTrackId(n.track_id);
      }
      jumpToTrack(
        n.track_id,
        n.metadata?.mediaType === 'video' ? 'video' : 'audio',
      );
      return;
    }

    if (n.type === 'genre_request' || n.type === 'genre_suggestion') {
      onNavigate({kind: 'tradez', mediaTab: activeMediaTab});
    }
  };

  const counts = useMemo(() => {
    let loadedAudio = 0;
    let loadedVideo = 0;

    for (const item of tracks) {
      if (item.media_type === 'video') loadedVideo += 1;
      else loadedAudio += 1;
    }

    return {
      audio: Math.max(mediaCounts.audio, loadedAudio),
      video: Math.max(mediaCounts.video, loadedVideo),
    };
  }, [tracks, mediaCounts]);

  // Prune stale deleted track IDs once the full 'all' feed has loaded completely
  useEffect(() => {
    if (
      !loadingFeed &&
      loadedTabsRef.current.has('all') &&
      !hasMoreByTab.all &&
      savedIds.length > 0
    ) {
      pruneMissingIds(new Set(tracks.map((t) => t.id)));
    }
  }, [loadingFeed, hasMoreByTab.all, tracks, savedIds.length, pruneMissingIds]);

  const activeSavedCount = useMemo(
    () => tracks.filter((t) => isSaved(t.id)).length,
    [tracks, isSaved],
  );

  const filteredTracks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matched = tracks.filter((t) => {
      if (savedOnlyFilter && !isSaved(t.id)) return false;
      if (activeMediaTab !== 'all' && t.media_type !== activeMediaTab) return false;
      if (embedSubFilter !== 'all') {
        const parsed = parseExternalEmbedUrl(t.audio_url);
        if (!parsed) return false;
        if (embedSubFilter === 'spotify_playlist') {
          if (parsed.subtype !== 'spotify_playlist' && parsed.subtype !== 'spotify_album') {
            return false;
          }
        } else if (parsed.subtype !== embedSubFilter) {
          return false;
        }
      }
      const trackGenre = t.genre?.trim() || UNDETERMINED_GENRE;
      if (selectedGenre !== 'all' && trackGenre !== selectedGenre) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        (t.description?.toLowerCase().includes(q) ?? false) ||
        (t.profile?.username?.toLowerCase().includes(q) ?? false) ||
        (t.profile?.display_name?.toLowerCase().includes(q) ?? false) ||
        trackGenre.toLowerCase().includes(q)
      );
    });

    const getCount = (track: TrackWithDetails, emoji: 'like' | 'dislike') =>
      track.reactions.find((r) => r.emoji === emoji)?.count ?? 0;
    const byNewest = (a: TrackWithDetails, b: TrackWithDetails) =>
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime();

    return [...matched].sort((a, b) => {
      if (sortBy === 'oldest') {
        return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      }
      if (sortBy === 'most_liked') {
        return getCount(b, 'like') - getCount(a, 'like') || byNewest(a, b);
      }
      if (sortBy === 'most_disliked') {
        return getCount(b, 'dislike') - getCount(a, 'dislike') || byNewest(a, b);
      }
      if (sortBy === 'most_plays') {
        return Number(b.plays_count ?? 0) - Number(a.plays_count ?? 0) || byNewest(a, b);
      }
      if (sortBy === 'most_commented') {
        return b.comments.length - a.comments.length || byNewest(a, b);
      }
      return byNewest(a, b);
    });
  }, [
    tracks,
    activeMediaTab,
    embedSubFilter,
    selectedGenre,
    searchQuery,
    savedOnlyFilter,
    isSaved,
    savedIds,
    sortBy,
  ]);

  const visibleFeedTracks = useMemo(
    () => filteredTracks.slice(0, visibleLimit),
    [filteredTracks, visibleLimit],
  );

  const fullPlayerTrack = useMemo(
    () => (fullPlayerTrackId ? tracks.find((t) => t.id === fullPlayerTrackId) ?? null : null),
    [fullPlayerTrackId, tracks],
  );

  const ownTracks = useMemo(
    () =>
      user
        ? tracks.filter(
            (t) =>
              t.user_id === user.id &&
              (!t.provider || !activeProvider || t.provider === activeProvider),
          )
        : [],
    [tracks, user, activeProvider],
  );

  useEffect(() => {
    if (route.kind === 'profile') {
      setTrackOrder(ownTracks.map((t) => t.id));
    } else {
      setTrackOrder(visibleFeedTracks.map((t) => t.id));
    }
  }, [route.kind, visibleFeedTracks, ownTracks, setTrackOrder]);

  const handleAddComment = async (
    trackId: string,
    body: string,
    replyTarget?: {
      parentId: string;
      username: string;
      recipientId?: string;
      recipientProvider?: AuthProviderType;
    } | null,
    media?: {
      url: string;
      type: KlipyMediaType;
    } | null,
  ) => {
    if (!user || !profile || !activeProvider) {
      openSignInModal('Sign in with Discord or Google to comment.');
      return;
    }
    if (timeoutInfo.timedOut) {
      showError('Timed out', 'You are currently muted from commenting.');
      return;
    }

    const targetTrack = tracks.find((t) => t.id === trackId);
    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const optimisticComment: CommentWithProfile = {
      id: tempId,
      track_id: trackId,
      user_id: user.id,
      provider: activeProvider,
      parent_id: replyTarget?.parentId ?? null,
      reply_to_username: replyTarget?.username ?? null,
      body,
      media_url: media?.url ?? null,
      media_type: media?.type ?? null,
      created_at: new Date().toISOString(),
      profile: {
        id: profile.id,
        provider: activeProvider,
        username: profile.username,
        avatar_url: profile.avatar_url,
        is_owner: profile.is_owner,
      },
    };

    setTracks((prev) =>
      prev.map((t) =>
        t.id === trackId ? {...t, comments: [...t.comments, optimisticComment]} : t,
      ),
    );

    try {
      const created = await tradezService.addComment(
        trackId,
        user.id,
        activeProvider,
        body,
        replyTarget,
        targetTrack
          ? {
              ownerId: targetTrack.user_id,
              ownerProvider: (targetTrack.provider ??
                targetTrack.profile?.provider ??
                'google') as AuthProviderType,
              trackTitle: targetTrack.title,
              mediaType: targetTrack.media_type,
              isOwnerActor: profile.is_owner === true,
            }
          : undefined,
        media,
      );
      klipyAnalytics.trackEngagement('comment', {
        trackId,
        hasMedia: Boolean(media?.url),
      });

      const finalComment: CommentWithProfile = {
        ...created,
        profile: created.profile ?? optimisticComment.profile,
      };

      setTracks((prev) =>
        prev.map((t) => {
          if (t.id !== trackId) return t;
          const withoutTemp = t.comments.filter((c) => c.id !== tempId);
          if (withoutTemp.some((c) => c.id === finalComment.id)) {
            return {...t, comments: withoutTemp};
          }
          return {...t, comments: [...withoutTemp, finalComment]};
        }),
      );
    } catch (err) {
      setTracks((prev) =>
        prev.map((t) =>
          t.id === trackId
            ? {...t, comments: t.comments.filter((c) => c.id !== tempId)}
            : t,
        ),
      );
      showError('Could not post comment', err);
      throw err;
    }
  };

  const handleDeleteComment = async (trackId: string, commentId: string) => {
    if (!user || !activeProvider) return;
    const previousTracks = tracks;
    setTracks((prev) =>
      prev.map((t) =>
        t.id === trackId
          ? {...t, comments: t.comments.filter((c) => c.id !== commentId)}
          : t,
      ),
    );

    try {
      await tradezService.deleteComment(
        commentId,
        user.id,
        activeProvider,
        profile?.is_owner === true,
      );
      showSuccess('Comment deleted');
    } catch (err) {
      setTracks(previousTracks);
      showError('Could not delete comment', err);
    }
  };

  const handleToggleCommentLike = useCallback(
    async (trackId: string, commentId: string) => {
      if (!user || !profile || !activeProvider) {
        openSignInModal('Sign in with Discord or Google to like comments.');
        return;
      }
      if (timeoutInfo.timedOut) {
        showError('Timed out', 'You are currently muted.');
        return;
      }

      const targetTrack = tracksRef.current.find((t) => t.id === trackId);
      const targetComment = targetTrack?.comments.find((c) => c.id === commentId);
      if (!targetTrack || !targetComment) return;

      const nextLiked = !(targetComment.likedByMe ?? false);
      const prevLiked = Boolean(targetComment.likedByMe);
      const prevCount = targetComment.likeCount ?? 0;

      // 0ms optimistic state update
      setTracks((prev) =>
        prev.map((t) =>
          t.id !== trackId
            ? t
            : {
                ...t,
                comments: t.comments.map((c) =>
                  c.id !== commentId
                    ? c
                    : {
                        ...c,
                        likedByMe: nextLiked,
                        likeCount: Math.max(0, (c.likeCount ?? 0) + (nextLiked ? 1 : -1)),
                      },
                ),
              },
        ),
      );

      try {
        await tradezService.toggleCommentLike({
          commentId,
          trackId,
          userId: user.id,
          provider: activeProvider,
          shouldLike: nextLiked,
          trackTitle: targetTrack.title,
          commentOwnerId: targetComment.user_id,
          commentOwnerProvider: (targetComment.provider ??
            targetComment.profile?.provider ??
            'google') as AuthProviderType,
          isOwnerActor: profile.is_owner === true,
        });
      } catch (err) {
        setTracks((prev) =>
          prev.map((t) =>
            t.id !== trackId
              ? t
              : {
                  ...t,
                  comments: t.comments.map((c) =>
                    c.id !== commentId
                      ? c
                      : {...c, likedByMe: prevLiked, likeCount: prevCount},
                  ),
                },
          ),
        );
        showError('Could not update comment like', err);
      }
    },
    [user, profile, activeProvider, timeoutInfo.timedOut, openSignInModal, showError],
  );

  const handleDeleteTrack = async (trackId: string) => {
    if (!user || !activeProvider) return;
    const previousTracks = tracks;
    const target = tracks.find((t) => t.id === trackId);
    setTracks((prev) => prev.filter((t) => t.id !== trackId));

    try {
      await tradezService.deleteTrack(
        trackId,
        user.id,
        activeProvider,
        profile?.is_owner === true,
      );
      if (target) {
        setMediaCounts((prev) => ({
          ...prev,
          [target.media_type]: Math.max(0, prev[target.media_type] - 1),
        }));
      }
      showSuccess('Demo removed');
    } catch (err) {
      setTracks(previousTracks);
      showError('Could not delete demo', err);
    }
  };

  const handleOpenEditTrack = useCallback(
    (track: TrackWithDetails) => {
      if (!user || !activeProvider) {
        openSignInModal('Sign in with Discord or Google to edit this post.');
        return;
      }
      setEditingTrack(track);
    },
    [user, activeProvider, openSignInModal],
  );

  const handleOpenSuggestGenre = useCallback(
    (track: TrackWithDetails) => {
      if (!user || !activeProvider) {
        openSignInModal('Sign in with Discord or Google to suggest a genre tag.');
        return;
      }
      setSuggestingGenreTrack(track);
    },
    [user, activeProvider, openSignInModal],
  );

  const handleOfferTrade = useCallback(
    (track: TrackWithDetails) => {
      if (!user || !activeProvider) {
        openSignInModal('Sign in to send a trade offer.');
        return;
      }
      if (timeoutInfo.timedOut) {
        showError('Timed out', 'You are currently muted from trading.');
        return;
      }
      setTradeTargetTrack(track);
    },
    [user, activeProvider, timeoutInfo.timedOut, openSignInModal, showError],
  );

  const handleRequestTradeWithProfile = useCallback(
    (target: ProfileSummary) => {
      if (!user || !activeProvider) {
        openSignInModal('Sign in to send a trade offer.');
        return;
      }
      if (timeoutInfo.timedOut) {
        showError('Timed out', 'You are currently muted from trading.');
        return;
      }
      const targetProvider = (target.provider ?? 'google') as AuthProviderType;
      const loadedCandidate = tracksRef.current.find(
        (t) =>
          t.user_id === target.id &&
          (t.provider ?? 'google') === targetProvider &&
          t.media_type !== 'spotify',
      );
      if (loadedCandidate) {
        setTradeTargetProfile(null);
        setTradeTargetTrack(loadedCandidate);
        return;
      }
      void tradezService
        .fetchUserTracks(target.id, user.id, targetProvider, activeProvider)
        .then((userTracks) => {
          const candidate = userTracks.find((t) => t.media_type !== 'spotify');
          if (candidate) {
            setTradeTargetProfile(null);
            setTradeTargetTrack(candidate);
          } else {
            // Allow requesting a trade with ANY user even before they post a demo
            setTradeTargetTrack(null);
            setTradeTargetProfile({...target, provider: targetProvider});
          }
        })
        .catch(() => {
          setTradeTargetTrack(null);
          setTradeTargetProfile({...target, provider: targetProvider});
        });
    },
    [user, activeProvider, timeoutInfo.timedOut, openSignInModal, showError],
  );

  const handleInlineGenreRequest = async (e: FormEvent) => {
    e.preventDefault();
    if (submittingGenreRequest) return;
    if (!user || !activeProvider) {
      openSignInModal('Sign in to request a new genre.');
      return;
    }
    if (timeoutInfo.timedOut) {
      showError('Timed out', 'You are currently muted.');
      return;
    }
    const parsed = genreNameSchema.safeParse(newGenreInput);
    if (!parsed.success) {
      showError(
        'Check genre name',
        parsed.error.issues[0]?.message ?? 'Enter 2-40 characters.',
      );
      return;
    }

    setSubmittingGenreRequest(true);
    try {
      await genreService.submitGenreRequest({
        userId: user.id,
        provider: activeProvider,
        requestedGenre: parsed.data,
      });
      setNewGenreInput('');
      showSuccess('Genre requested', `"${parsed.data}" sent for review.`);
      void refreshOwnerPendingCounts();
    } catch (err) {
      showError('Could not request genre', err);
    } finally {
      setSubmittingGenreRequest(false);
    }
  };

  const onlineCount = useMemo(() => {
    let count = 0;
    for (const m of members) {
      if (onlineKeys.has(buildMemberKey(m.id, m.provider))) count += 1;
    }
    return count;
  }, [members, onlineKeys]);

  return (
    <ProfilePopoverProvider
      members={members}
      onlineKeys={onlineKeys}
      currentUserId={user?.id ?? null}
      currentProvider={activeProvider}
      isCurrentUserOwner={profile?.is_owner === true}
      onNavigateToProfile={navigateToProfile}
      onOpenDMWithProfile={handleOpenDMWithProfile}
      onRequestTradeWithProfile={handleRequestTradeWithProfile}
      onModerateUser={(target) => setModerationTarget(target)}
      onRequireSignIn={openSignInModal}
    >
      <div className="relative flex min-h-dvh flex-col overflow-x-clip bg-zinc-50 text-zinc-900 dark:bg-[var(--aftloz-bg)] dark:text-zinc-100">
        {/* Ambient Studio Atmosphere (desktop only for Android scroll fps, disabled in Lite Mode) */}
        <div
          aria-hidden="true"
          className="aftloz-ambient-glow pointer-events-none fixed inset-0 z-0 hidden overflow-hidden md:block"
        >
          <div
            className="absolute -left-28 -top-32 h-[420px] w-[420px] rounded-full opacity-[0.06] blur-[110px]"
            style={{background: 'var(--aftloz-accent)'}}
          />
          <div
            className="absolute -bottom-36 right-[-6%] h-[380px] w-[380px] rounded-full opacity-[0.05] blur-[120px]"
            style={{background: 'var(--aftloz-secondary)'}}
          />
        </div>
        <Navbar
          user={user}
          profile={profile}
          provider={activeProvider}
          route={route}
          desktopPanelOpen={desktopPanelOpen}
          membersOpen={membersOpen}
          onlineCount={onlineCount}
          notifications={userNotifications}
          unreadNotificationsCount={unreadNotificationsCount}
          unreadDmsCount={unreadDmsCount}
          ongoingDisputesCount={ongoingDisputesCount}
          onToggleDesktopPanel={() => setDesktopPanelOpen((prev) => !prev)}
          onToggleMembers={() => setMembersOpen((prev) => !prev)}
          onOpenMobileDrawer={() => setMobileDrawerOpen(true)}
          onNavigate={onNavigate}
          onOpenDrop={handleOpenDrop}
          onOpenProfile={handleOpenOwnProfile}
          onOpenDMs={handleOpenDMInbox}
          onOpenQuickSearch={() => setQuickSearchOpen(true)}
          onOpenSignIn={openSignInModal}
          onSignOut={onSignOut}
          onMarkNotificationRead={handleMarkNotificationRead}
          onMarkManyNotificationsRead={handleMarkManyNotificationsRead}
          onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
          onDeleteAllNotifications={handleDeleteAllUserNotifications}
          onAcceptFriendNotification={handleAcceptFriendNotification}
          onDeclineFriendNotification={handleDeclineFriendNotification}
          onSelectNotification={handleSelectNotification}
        />

        <div className="flex flex-1">
          <DiscordSidebar
            user={user}
            profile={profile}
            provider={activeProvider}
            route={route}
            totalDemosCount={counts.audio + counts.video}
            incomingTradesCount={incomingTradesCount}
            ongoingDisputesCount={ongoingDisputesCount}
            ownerPendingCount={ownerPendingCount}
            desktopPanelOpen={desktopPanelOpen}
            mobileDrawerOpen={mobileDrawerOpen}
            onCloseMobileDrawer={() => setMobileDrawerOpen(false)}
            onSelectChannel={handleSelectChannel}
            onOpenSignIn={openSignInModal}
            onOpenSiteFeedback={() => {
              if (!user) {
                openSignInModal('Sign in to send a site suggestion.');
                return;
              }
              setSiteFeedbackOpen(true);
            }}
            onOpenSupportModal={() => setSupportModalOpen(true)}
            onOpenTerms={(section) => onNavigate({kind: 'terms', section})}
            onSignOut={onSignOut}
          />

          <main
            className={`relative z-10 min-w-0 flex-1 scroll-pb-28 px-4 py-4 sm:px-6 sm:py-5 ${
              activeTrackId
                ? 'pb-[calc(10rem+env(safe-area-inset-bottom))] md:pb-28'
                : 'pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-8'
            }`}
          >
            <AnimatePresence initial={false}>
              {ownerTypingState.isTyping ? (
                <motion.div
                  key="owner-typing-indicator"
                  initial={{opacity: 0, y: -6}}
                  animate={{opacity: 1, y: 0}}
                  exit={{opacity: 0, y: -4}}
                  transition={{duration: 0.18, ease: [0.16, 1, 0.3, 1]}}
                  role="status"
                  className="relative mb-3 overflow-hidden rounded-xl border border-[var(--aftloz-accent-border)] bg-[#0b0b0f] px-3.5 py-2.5 text-xs text-white"
                >
                  <div className="relative flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-[var(--aftloz-accent-border)] bg-[var(--aftloz-accent-soft)] text-[var(--aftloz-accent)]">
                        <Crown className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="truncate font-semibold text-zinc-100">
                          {ownerTypingState.ownerName
                            ? `${ownerTypingState.ownerName} is typing an announcement...`
                            : 'Owner is typing an announcement...'}
                        </span>
                        <span className="hidden rounded border border-white/[0.1] bg-white/[0.05] px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-zinc-400 sm:inline">
                          Live
                        </span>
                      </div>
                    </div>
                    <span className="flex h-3.5 shrink-0 items-end gap-[2px]" aria-hidden="true">
                      <span className="aftloz-eq-bar h-full w-[2px] rounded-full bg-[var(--aftloz-accent)]" />
                      <span
                        className="aftloz-eq-bar h-full w-[2px] rounded-full bg-[var(--aftloz-accent)]"
                        style={{animationDelay: '140ms'}}
                      />
                      <span
                        className="aftloz-eq-bar h-full w-[2px] rounded-full bg-[var(--aftloz-accent)]"
                        style={{animationDelay: '280ms'}}
                      />
                    </span>
                  </div>
                </motion.div>
              ) : null}

              {activeAnnouncement &&
              activeAnnouncement.id !== dismissedAnnouncementId ? (
                <motion.div
                  key={activeAnnouncement.id}
                  initial={{opacity: 0, y: -8}}
                  animate={{opacity: 1, y: 0}}
                  exit={{opacity: 0, y: -6}}
                  transition={{duration: 0.2, ease: [0.16, 1, 0.3, 1]}}
                  role="status"
                  className={`relative mb-5 overflow-hidden rounded-2xl border bg-[#0b0b0f] text-white ${
                    activeAnnouncement.tone === 'rose'
                      ? 'border-rose-500/40'
                      : activeAnnouncement.tone === 'cyan'
                        ? 'border-sky-400/40'
                        : activeAnnouncement.tone === 'emerald'
                          ? 'border-emerald-400/40'
                          : 'border-[var(--aftloz-accent-border)]'
                  }`}
                >
                  {/* Top Studio Accent Rail */}
                  <div
                    aria-hidden="true"
                    className={`relative h-[2px] w-full overflow-hidden ${
                      activeAnnouncement.tone === 'rose'
                        ? 'bg-rose-500/50'
                        : activeAnnouncement.tone === 'cyan'
                          ? 'bg-sky-400/50'
                          : activeAnnouncement.tone === 'emerald'
                            ? 'bg-emerald-400/50'
                            : 'bg-[var(--aftloz-accent)]/60'
                    }`}
                  />

                  <div className="relative flex items-start justify-between gap-3 px-4 py-3.5 sm:items-center sm:px-5 sm:py-4">
                    <div className="flex min-w-0 items-start gap-3.5 sm:items-center">
                      <span
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                          activeAnnouncement.tone === 'rose'
                            ? 'border-rose-400/40 bg-rose-500/15 text-rose-300'
                            : activeAnnouncement.tone === 'cyan'
                              ? 'border-sky-400/40 bg-sky-500/15 text-sky-300'
                              : activeAnnouncement.tone === 'emerald'
                                ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300'
                                : 'border-[var(--aftloz-accent-border)] bg-[var(--aftloz-accent-soft)] text-[var(--aftloz-accent)]'
                        }`}
                      >
                        <Megaphone className="h-4.5 w-4.5" aria-hidden="true" />
                      </span>

                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2 text-[10px]">
                          <span
                            className={`inline-flex items-center gap-1 font-mono font-bold uppercase tracking-[0.16em] ${
                              activeAnnouncement.tone === 'rose'
                                ? 'text-rose-300'
                                : activeAnnouncement.tone === 'cyan'
                                  ? 'text-sky-300'
                                  : activeAnnouncement.tone === 'emerald'
                                    ? 'text-emerald-300'
                                    : 'text-[var(--aftloz-accent)]'
                            }`}
                          >
                            <Crown className="h-3 w-3" aria-hidden="true" />
                            <span>Owner Broadcast</span>
                          </span>
                          <span className="text-zinc-600" aria-hidden="true">
                            ·
                          </span>
                          <span className="font-mono uppercase tracking-wider text-zinc-400">
                            Live Notice
                          </span>
                        </div>
                        <p className="font-display text-sm font-bold leading-snug tracking-tight text-white sm:text-[15px]">
                          {activeAnnouncement.message}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setDismissedAnnouncementId(activeAnnouncement.id)}
                      aria-label="Dismiss announcement"
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.04] text-zinc-400 transition-colors hover:bg-white/[0.1] hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </motion.div>
              ) : null}
            </AnimatePresence>

            {timeoutInfo.timedOut ? (
              <div
                role="status"
                className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-500/55 bg-amber-500/12 px-4 py-3 text-xs text-amber-800 dark:text-amber-200"
              >
                <div className="flex items-center gap-2.5">
                  <ShieldAlert className="h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
                  <div>
                    <span className="font-extrabold">Account Muted</span>
                    {timeoutRemainingLabel ? (
                      <span className="ml-2 font-mono font-bold tabular-nums">
                        · {timeoutRemainingLabel} left
                      </span>
                    ) : null}
                    {timeoutInfo.reason ? (
                      <p className="mt-0.5 text-[11px] opacity-85">
                        Reason: {timeoutInfo.reason}
                      </p>
                    ) : null}
                  </div>
                </div>
                <span className="text-[11px] font-semibold opacity-80">
                  Read-only mode active
                </span>
              </div>
            ) : null}

            <ErrorBoundary
              resetKey={`${route.kind}:${route.kind === 'public-profile' ? route.username : ''}`}
              onResetRoute={() => onNavigate({kind: 'home'})}
            >
              <AnimatePresence mode="wait">
                <motion.div
                  key={`${route.kind}:${route.kind === 'public-profile' ? route.username : ''}`}
                  initial={{opacity: 0, y: 8}}
                  animate={{opacity: 1, y: 0}}
                  exit={{opacity: 0, y: -6}}
                  transition={{duration: 0.18, ease: [0.22, 1, 0.36, 1]}}
                >
              {route.kind === 'home' ? (
                <HomeView
                  isSignedIn={Boolean(user)}
                  userId={user?.id ?? null}
                  provider={activeProvider}
                  profile={profile}
                  tracks={tracks}
                  members={members}
                  loadingTracks={loadingFeed}
                  loadingMembers={loadingMembers}
                  isTimedOut={timeoutInfo.timedOut}
                  hideLobbyCard={membersOpen && rightRailTab === 'chat'}
                  onNavigate={onNavigate}
                  onOpenSignIn={openSignInModal}
                  onJumpToTrack={(id) => jumpToTrack(id)}
                  onOpenTrade={(roomId) => {
                    setInitialTradeRoomId(roomId);
                    onNavigate({kind: 'trades', initialSubTab: 'trades'});
                  }}
                  onNavigateToProfile={navigateToProfile}
                />
              ) : route.kind === 'public-profile' ? (
                <Suspense fallback={<LazyTabFallback />}>
                  <PublicProfileView
                    username={route.username}
                    currentUser={user}
                    currentSession={session}
                    currentProfile={profile}
                    currentProvider={activeProvider}
                    onProfileUpdated={onProfileUpdated}
                    onSignOut={user ? onSignOut : undefined}
                    onOpenDMWithProfile={handleOpenDMWithProfile}
                    onEditTrack={handleOpenEditTrack}
                    onSuggestGenre={handleOpenSuggestGenre}
                    onOfferTrade={handleOfferTrade}
                    onRequestTradeWithProfile={handleRequestTradeWithProfile}
                    onModerateUser={(target) => setModerationTarget(target)}
                    onNavigateToProfile={navigateToProfile}
                    onBackHome={() => onNavigate({kind: 'tradez', mediaTab: 'all'})}
                    onRequireSignIn={openSignInModal}
                  />
                </Suspense>
              ) : route.kind === 'trades' ? (
                <Suspense fallback={<LazyTabFallback />}>
                  <TradesView
                    userId={user?.id ?? null}
                    provider={activeProvider}
                    isOwnerActor={profile?.is_owner === true}
                    isTimedOut={timeoutInfo.timedOut}
                    completedTradesCount={profile?.successful_trades_count ?? 0}
                    approvedGenres={approvedGenres}
                    initialSubTab={route.initialSubTab}
                    initialRoomId={initialTradeRoomId}
                    onClearInitialRoomId={() => setInitialTradeRoomId(null)}
                    onActiveRoomChange={setInActiveTradeRoom}
                    onTradeCompleted={() => {
                      klipyAnalytics.trackEngagement('trade_completed');
                      if (user) {
                        void authService
                          .getProfile(user)
                          .then((fresh) => {
                            if (fresh) onProfileUpdated(fresh);
                          })
                          .catch(() => undefined);
                      }
                      void loadMembers();
                      void refreshIncomingTrades();
                    }}
                    onJumpToTrack={(trackId, mediaType) =>
                      jumpToTrack(trackId, mediaType)
                    }
                    onNavigateToProfile={navigateToProfile}
                    onOpenSignIn={openSignInModal}
                  />
                </Suspense>
              ) : route.kind === 'sirens' ? (
                <Suspense fallback={<LazyTabFallback />}>
                  <SirenBattlesView
                    userId={user?.id ?? null}
                    provider={activeProvider}
                    profile={profile}
                    initialRoomCode={route.roomCode}
                    onNavigateRoomCode={(code) =>
                      onNavigate(code ? {kind: 'sirens', roomCode: code} : {kind: 'sirens'})
                    }
                    onBackToFeed={() => onNavigate({kind: 'tradez'})}
                    onOpenSignIn={openSignInModal}
                  />
                </Suspense>
              ) : route.kind === 'crews' ? (
                <Suspense fallback={<LazyTabFallback />}>
                  <CrewsView
                    userId={user?.id ?? null}
                    provider={activeProvider}
                    profile={profile}
                    isTimedOut={timeoutInfo.timedOut}
                    onNavigateToProfile={navigateToProfile}
                    onCrewMembershipChanged={(crew) => {
                      if (!profile) return;
                      onProfileUpdated({
                        ...profile,
                        crew_id: crew?.id ?? null,
                        crew,
                      });
                    }}
                    onOpenSignIn={openSignInModal}
                    onOpenOwnerHub={() => onNavigate({kind: 'owner'})}
                  />
                </Suspense>
              ) : route.kind === 'notifications' ? (
                <Suspense fallback={<LazyTabFallback />}>
                  <NotificationsView
                    isSignedIn={Boolean(user)}
                    notifications={userNotifications}
                    unreadCount={unreadNotificationsCount}
                    onMarkRead={handleMarkNotificationRead}
                    onMarkManyRead={handleMarkManyNotificationsRead}
                    onMarkAllRead={handleMarkAllNotificationsRead}
                    onDeleteNotification={handleDeleteNotification}
                    onDeleteManyNotifications={handleDeleteManyNotifications}
                    onDeleteAll={handleDeleteAllUserNotifications}
                    onAcceptFriendRequest={handleAcceptFriendNotification}
                    onDeclineFriendRequest={handleDeclineFriendNotification}
                    onSelectNotification={handleSelectNotification}
                    onOpenSignIn={openSignInModal}
                  />
                </Suspense>
              ) : route.kind === 'owner' ? (
                profile?.is_owner === true ? (
                  <Suspense fallback={<LazyTabFallback />}>
                    <OwnerHubView
                      userId={user?.id ?? null}
                      provider={activeProvider}
                      profile={profile}
                      ownerAlerts={ownerRequestAlerts}
                      onMarkAlertRead={handleMarkNotificationRead}
                      onMarkAllAlertsRead={handleMarkAllOwnerAlertsRead}
                      onDeleteAlert={handleDeleteNotification}
                      onDeleteAllAlerts={handleDeleteAllOwnerAlerts}
                      onNavigateToProfile={navigateToProfile}
                      onJumpToTrack={jumpToTrack}
                      onDataChanged={() => {
                        void loadApprovedGenres();
                        void refreshOwnerPendingCounts();
                        void loadFeed(activeMediaTab, false);
                      }}
                    />
                  </Suspense>
                ) : null
              ) : route.kind === 'messages' ? (
                <Suspense fallback={<LazyTabFallback />}>
                  <DirectMessagesView
                    userId={user?.id ?? null}
                    provider={activeProvider}
                    myUsername={profile?.username ?? null}
                    initialPartner={dmPartner}
                    onlineKeys={onlineKeys}
                    onClearInitialPartner={() => setDmPartner(null)}
                    onUnreadCountChange={setUnreadDmsCount}
                    onNavigateToProfile={navigateToProfile}
                    onOpenSignIn={openSignInModal}
                  />
                </Suspense>
              ) : route.kind === 'credits' ? (
                <Suspense fallback={<LazyTabFallback />}>
                  <CreditsView
                    currentProfile={profile}
                    onNavigateToProfile={navigateToProfile}
                  />
                </Suspense>
              ) : route.kind === 'terms' ? (
                <Suspense fallback={<LazyTabFallback />}>
                  <TermsView
                    initialSection={route.section}
                    onSectionChange={(section) => onNavigate({kind: 'terms', section})}
                    onBack={() => onNavigate({kind: 'home'})}
                  />
                </Suspense>
              ) : route.kind === 'settings' ? (
                <Suspense fallback={<LazyTabFallback />}>
                  <SettingsView
                    user={user}
                    session={session}
                    profile={profile}
                    provider={activeProvider}
                    onProfileUpdated={onProfileUpdated}
                    onAccountDeleted={onAccountDeleted}
                    onOpenSignIn={openSignInModal}
                    onNavigateToProfile={navigateToProfile}
                    onOpenSupportModal={() => setSupportModalOpen(true)}
                    onOpenTerms={(section) => onNavigate({kind: 'terms', section})}
                  />
                </Suspense>
              ) : route.kind === 'profile' && user && profile ? (
                <Suspense fallback={<LazyTabFallback />}>
                  <ProfileView
                    profile={profile}
                    tracks={ownTracks}
                    loadingTracks={loadingFeed}
                    currentUser={user}
                    currentSession={session}
                    currentProvider={activeProvider}
                    isOwnProfile
                    isOwner={profile.is_owner === true}
                    onProfileUpdated={onProfileUpdated}
                    onSignOut={onSignOut}
                    onOpenDMWithProfile={handleOpenDMWithProfile}
                    onToggleReaction={handleToggleReaction}
                    onAddComment={handleAddComment}
                    onDeleteComment={handleDeleteComment}
                    onEditTrack={handleOpenEditTrack}
                    onDeleteTrack={handleDeleteTrack}
                    onSuggestGenre={handleOpenSuggestGenre}
                    onOfferTrade={handleOfferTrade}
                    onModerateUser={(target) => setModerationTarget(target)}
                    onNavigateToProfile={navigateToProfile}
                    onRequireSignIn={openSignInModal}
                  />
                </Suspense>
              ) : (
                <section aria-label="Live Feed" className="min-w-0 space-y-5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-wrap items-center gap-3">
                      <div>
                        <h1 className="font-display text-2xl font-extrabold tracking-tight text-zinc-900 dark:text-white">
                          Live Feed
                        </h1>
                        <p className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                          Demos, WIP clips, and simple Spotify listens
                        </p>
                      </div>

                      <div
                        role="tablist"
                        aria-label="Media type filter"
                        className="aftloz-card inline-flex min-h-[40px] max-w-full items-center overflow-x-auto rounded-xl border border-zinc-200/80 p-1 dark:border-white/[0.08]"
                      >
                        {(
                          [
                            {id: 'all', label: 'All', icon: null},
                            {id: 'audio', label: 'Audio', icon: null},
                            {id: 'video', label: 'Video', icon: null},
                            {id: 'youtube', label: 'YouTube', icon: 'youtube'},
                            {id: 'spotify', label: 'Spotify', icon: 'spotify'},
                            {id: 'tiktok', label: 'TikTok', icon: 'tiktok'},
                          ] as const
                        ).map((opt) => {
                          const active = activeMediaTab === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              role="tab"
                              aria-selected={active}
                              aria-label={opt.label}
                              title={opt.label}
                              onClick={() => handleSelectMediaFilter(opt.id)}
                              className={`relative flex min-h-[30px] shrink-0 items-center justify-center whitespace-nowrap rounded-lg text-xs font-bold transition-colors ${
                                opt.icon ? 'min-w-[34px] px-2' : 'px-3'
                              } ${
                                active
                                  ? 'text-[var(--aftloz-accent-contrast)]'
                                  : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
                              }`}
                            >
                              {active ? (
                                <motion.span
                                  layoutId="feed-media-tab"
                                  transition={{type: 'spring', stiffness: 440, damping: 32}}
                                  className="aftloz-accent-bg pointer-events-none absolute inset-0 rounded-lg shadow-sm"
                                />
                              ) : null}
                              <span className="relative z-10 inline-flex items-center justify-center">
                                {opt.icon === 'youtube' ? (
                                  <YouTubeBrandIcon
                                    className={`h-4 w-4 ${active ? 'text-current' : 'text-[#FF0000]'}`}
                                  />
                                ) : opt.icon === 'spotify' ? (
                                  <SpotifyBrandIcon
                                    className={`h-4 w-4 ${active ? 'text-current' : 'text-[#1DB954]'}`}
                                  />
                                ) : opt.icon === 'tiktok' ? (
                                  <TikTokLogoIcon className="h-3.5 w-3.5" />
                                ) : (
                                  opt.label
                                )}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative flex-1 sm:w-52 sm:flex-initial">
                        <Search
                          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
                          aria-hidden="true"
                        />
                        <input
                          type="search"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Search title, genre, @handle..."
                          aria-label="Search title, genre, or handle"
                          className="aftloz-card min-h-[42px] w-full rounded-xl border border-zinc-200/80 pl-9 pr-3 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[var(--aftloz-accent)] focus:outline-none dark:border-white/[0.08] dark:text-zinc-100 dark:placeholder:text-[#a1a1aa]"
                        />
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setSavedOnlyFilter((prev) => {
                            const next = !prev;
                            if (next && activeMediaTab !== 'all') {
                              const hasSavedInTab = tracks.some(
                                (t) => t.media_type === activeMediaTab && isSaved(t.id),
                              );
                              if (!hasSavedInTab) {
                                setActiveMediaTab('all');
                                setEmbedSubFilter('all');
                              }
                            }
                            return next;
                          });
                        }}
                        aria-pressed={savedOnlyFilter}
                        title="Show bookmarked demos"
                        className={`inline-flex min-h-[42px] items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 text-xs font-bold transition-colors ${
                          savedOnlyFilter
                            ? 'aftloz-accent-soft'
                            : 'aftloz-card border-zinc-200/80 text-zinc-600 hover:text-zinc-900 dark:border-white/[0.08] dark:text-zinc-300 dark:hover:text-white'
                        }`}
                      >
                        <Bookmark
                          className={`h-3.5 w-3.5 shrink-0 ${savedOnlyFilter ? 'fill-current' : ''}`}
                          aria-hidden="true"
                        />
                        <span className="hidden sm:inline">Saved</span>
                        {activeSavedCount > 0 ? (
                          <span className="font-mono text-[11px] tabular-nums opacity-80">
                            {activeSavedCount}
                          </span>
                        ) : null}
                      </button>

                      <button
                        type="button"
                        onClick={() => setAutoPlayNext(!autoPlayNext)}
                        aria-pressed={autoPlayNext}
                        title="Radio Mode: auto-play next track"
                        className={`inline-flex min-h-[42px] items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 text-xs font-bold transition-colors ${
                          autoPlayNext
                            ? 'aftloz-accent-soft'
                            : 'aftloz-card border-zinc-200/80 text-zinc-600 hover:text-zinc-900 dark:border-white/[0.08] dark:text-zinc-300 dark:hover:text-white'
                        }`}
                      >
                        <Radio className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="hidden sm:inline">Radio</span>
                      </button>

                      <div className="aftloz-card relative inline-flex min-h-[42px] shrink-0 items-center rounded-xl border border-zinc-200/80 dark:border-white/[0.08]">
                        <ArrowUpDown
                          className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-zinc-400"
                          aria-hidden="true"
                        />
                        <select
                          aria-label="Sort feed"
                          value={sortBy}
                          onChange={(e) => setSortBy(e.target.value as FeedSortOption)}
                          className="min-h-[40px] cursor-pointer appearance-none rounded-xl bg-transparent pl-7 pr-7 text-xs font-bold text-zinc-700 focus:outline-none dark:text-zinc-200"
                        >
                          <option value="newest">Newest</option>
                          <option value="most_liked">Most Liked</option>
                          <option value="most_plays">Most Plays</option>
                          <option value="most_commented">Most Commented</option>
                          <option value="most_disliked">Most Disliked</option>
                          <option value="oldest">Oldest</option>
                        </select>
                        <ChevronDown
                          className="pointer-events-none absolute right-2 h-3.5 w-3.5 text-zinc-400"
                          aria-hidden="true"
                        />
                      </div>

                      <div
                        role="group"
                        aria-label="Feed view layout"
                        className="aftloz-card inline-flex min-h-[42px] items-center rounded-xl border border-zinc-200/80 p-1 dark:border-white/[0.08]"
                      >
                        {(
                          [
                            {id: 'grid', label: 'Grid view', icon: LayoutGrid},
                            {id: 'compact', label: 'Compact view', icon: Rows3},
                          ] as const
                        ).map((mode) => {
                          const Icon = mode.icon;
                          const active = viewMode === mode.id;
                          return (
                            <button
                              key={mode.id}
                              type="button"
                              onClick={() => setViewMode(mode.id)}
                              aria-label={mode.label}
                              aria-pressed={active}
                              title={mode.label}
                              className={`relative flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg transition-colors ${
                                active
                                  ? 'aftloz-accent-text'
                                  : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                              }`}
                            >
                              {active ? (
                                <motion.span
                                  layoutId="feed-view-mode"
                                  transition={{type: 'spring', stiffness: 440, damping: 32}}
                                  className="aftloz-accent-soft pointer-events-none absolute inset-0 rounded-lg border"
                                />
                              ) : null}
                              <Icon className="relative z-10 h-4 w-4" aria-hidden="true" />
                            </button>
                          );
                        })}
                      </div>

                      <button
                        type="button"
                        onClick={() => void loadFeed(activeMediaTab, true)}
                        disabled={refreshing}
                        aria-label="Refresh feed"
                        className="aftloz-touch aftloz-card flex min-h-[42px] min-w-[42px] shrink-0 items-center justify-center rounded-xl border border-zinc-200/80 text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-50 dark:border-white/[0.08] dark:text-zinc-300 dark:hover:bg-white/[0.06]"
                      >
                        <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
                      </button>
                    </div>
                  </div>

                  {/* Subtle sub-filter bar for YouTube & Spotify tabs */}
                  {activeMediaTab === 'youtube' ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          {id: 'all', label: 'All'},
                          {id: 'youtube_video', label: 'YouTube'},
                          {id: 'youtube_music', label: 'YouTube Music'},
                          {id: 'youtube_playlist', label: 'Playlist'},
                        ] as const
                      ).map((sub) => {
                        const active = embedSubFilter === sub.id;
                        return (
                          <button
                            key={sub.id}
                            type="button"
                            onClick={() => setEmbedSubFilter(sub.id)}
                            className={`min-h-[30px] rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
                              active
                                ? 'aftloz-accent-soft'
                                : 'aftloz-card border-zinc-200/80 text-zinc-600 hover:text-zinc-900 dark:border-white/[0.08] dark:text-zinc-400 dark:hover:text-white'
                            }`}
                          >
                            {sub.label}
                          </button>
                        );
                      })}
                    </div>
                  ) : activeMediaTab === 'spotify' ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          {id: 'all', label: 'All'},
                          {id: 'spotify_track', label: 'Track'},
                          {id: 'spotify_playlist', label: 'Playlist'},
                        ] as const
                      ).map((sub) => {
                        const active = embedSubFilter === sub.id;
                        return (
                          <button
                            key={sub.id}
                            type="button"
                            onClick={() => setEmbedSubFilter(sub.id)}
                            className={`min-h-[30px] rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
                              active
                                ? 'aftloz-accent-soft'
                                : 'aftloz-card border-zinc-200/80 text-zinc-600 hover:text-zinc-900 dark:border-white/[0.08] dark:text-zinc-400 dark:hover:text-white'
                            }`}
                          >
                            {sub.label}
                          </button>
                        );
                      })}
                    </div>
                  ) : null}

                  {/* Collapsible Genres Dropdown + Inline Request a Genre */}
                  <div ref={genreDropdownRef} className="relative flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setGenresOpen((prev) => !prev)}
                      aria-expanded={genresOpen}
                      className={`inline-flex min-h-[38px] items-center gap-2 whitespace-nowrap rounded-xl border px-3.5 text-xs font-bold transition-colors ${
                        selectedGenre !== 'all' || genresOpen
                          ? 'aftloz-accent-soft'
                          : 'aftloz-card border-zinc-200/80 text-zinc-700 hover:border-zinc-300 dark:border-white/[0.08] dark:text-zinc-200'
                      }`}
                    >
                      <Tag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        Genres:{' '}
                        {selectedGenre === 'all' ? 'All' : selectedGenre}
                      </span>
                      <ChevronDown
                        className={`h-3.5 w-3.5 transition-transform duration-200 ${
                          genresOpen ? 'rotate-180' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </button>

                    {selectedGenre !== 'all' ? (
                      <button
                        type="button"
                        onClick={() => setSelectedGenre('all')}
                        className="min-h-[32px] rounded-lg px-2 text-[11px] font-semibold text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white"
                      >
                        Clear filter
                      </button>
                    ) : null}

                    <AnimatePresence>
                      {genresOpen ? (
                        <motion.div
                          initial={{opacity: 0, y: -6, scale: 0.98}}
                          animate={{opacity: 1, y: 0, scale: 1}}
                          exit={{opacity: 0, y: -6, scale: 0.98}}
                          transition={{duration: 0.16, ease: [0.22, 1, 0.36, 1]}}
                          className="aftloz-glass absolute left-0 top-full z-30 mt-2 w-full max-w-md rounded-2xl border border-zinc-200/80 bg-white/95 p-4 dark:border-white/[0.1] dark:bg-[var(--aftloz-surface)]/95"
                        >
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedGenre('all');
                              setGenresOpen(false);
                            }}
                            className={`inline-flex min-h-[34px] items-center gap-1 rounded-xl border px-3 text-xs font-bold transition-colors ${
                              selectedGenre === 'all'
                                ? 'aftloz-accent-soft'
                                : 'border-zinc-200/80 bg-zinc-50 text-zinc-700 hover:border-zinc-300 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)] dark:text-zinc-300'
                            }`}
                          >
                            {selectedGenre === 'all' ? <Check className="h-3 w-3" /> : null}
                            <span>All Genres</span>
                          </button>

                          {approvedGenres.map((genre) => {
                            const active = selectedGenre === genre;
                            return (
                              <button
                                key={genre}
                                type="button"
                                onClick={() => {
                                  setSelectedGenre(genre);
                                  setGenresOpen(false);
                                }}
                                className={`inline-flex min-h-[34px] items-center gap-1 rounded-xl border px-3 text-xs font-bold transition-colors ${
                                  active
                                    ? 'aftloz-accent-soft'
                                    : 'border-zinc-200/80 bg-zinc-50 text-zinc-700 hover:border-zinc-300 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)] dark:text-zinc-300'
                                }`}
                              >
                                {active ? <Check className="h-3 w-3" /> : null}
                                <span>{genre}</span>
                              </button>
                            );
                          })}

                          <button
                            type="button"
                            onClick={() => {
                              setSelectedGenre(UNDETERMINED_GENRE);
                              setGenresOpen(false);
                            }}
                            className={`inline-flex min-h-[34px] items-center gap-1 rounded-xl border px-3 text-xs font-bold transition-colors ${
                              selectedGenre === UNDETERMINED_GENRE
                                ? 'border-amber-500/60 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                                : 'border-zinc-200/80 bg-zinc-50 text-zinc-700 hover:border-zinc-300 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)] dark:text-zinc-300'
                            }`}
                          >
                            {selectedGenre === UNDETERMINED_GENRE ? (
                              <Check className="h-3 w-3" />
                            ) : null}
                            <span>{UNDETERMINED_GENRE}</span>
                          </button>
                        </div>

                        <form
                          onSubmit={handleInlineGenreRequest}
                          className="mt-3.5 border-t border-zinc-200/80 pt-3 dark:border-white/[0.07]"
                        >
                          <label
                            htmlFor="inline-genre-request"
                            className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-300"
                          >
                            Request a Genre
                          </label>
                          <div className="mt-1.5 flex items-center gap-2">
                            <input
                              id="inline-genre-request"
                              type="text"
                              maxLength={40}
                              value={newGenreInput}
                              onChange={(e) => setNewGenreInput(e.target.value)}
                              placeholder="e.g. Samoan Bass"
                              className="min-h-[38px] flex-1 rounded-xl border border-zinc-200/80 bg-zinc-50 px-3 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[var(--aftloz-accent)] focus:outline-none dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)] dark:text-zinc-100"
                            />
                            <button
                              type="submit"
                              disabled={submittingGenreRequest}
                              className="aftloz-accent-bg inline-flex min-h-[38px] items-center gap-1 rounded-xl px-3 text-xs font-extrabold hover:brightness-110 disabled:opacity-50"
                            >
                              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>{submittingGenreRequest ? 'Sending...' : 'Request'}</span>
                            </button>
                          </div>
                        </form>
                        </motion.div>
                      ) : null}
                    </AnimatePresence>
                  </div>

                  <Suspense fallback={<LazyTabFallback />}>
                    <AudioTradezList
                      tracks={visibleFeedTracks}
                      loading={loadingFeed}
                      error={feedError}
                      searchQuery={searchQuery}
                      currentUserId={user?.id ?? null}
                      currentProvider={activeProvider}
                      isOwner={profile?.is_owner === true}
                      isTimedOut={timeoutInfo.timedOut}
                      mediaFilter={activeMediaTab}
                      viewMode={viewMode}
                      highlightedTrackId={highlightedTrackId}
                      expandCommentsTrackId={expandCommentsTrackId}
                      allowCommentLikes
                      emptyTitle={
                        savedOnlyFilter && !searchQuery.trim()
                          ? 'No saved demos yet'
                          : undefined
                      }
                      emptySubtitle={
                        savedOnlyFilter && !searchQuery.trim()
                          ? 'Tap the bookmark icon on any demo to save it here for quick replay.'
                          : undefined
                      }
                      hasMore={
                        filteredTracks.length > visibleLimit ||
                        Boolean(hasMoreByTab[activeMediaTab])
                      }
                      loadingMore={loadingMore}
                      onLoadMore={() => void handleLoadMore()}
                      onRetry={() => void loadFeed(activeMediaTab, false)}
                      onOpenDrop={handleOpenDrop}
                      onToggleReaction={handleToggleReaction}
                      onAddComment={handleAddComment}
                      onDeleteComment={handleDeleteComment}
                      onToggleCommentLike={handleToggleCommentLike}
                      onEditTrack={handleOpenEditTrack}
                      onDeleteTrack={handleDeleteTrack}
                      onSuggestGenre={handleOpenSuggestGenre}
                      onOfferTrade={handleOfferTrade}
                      onOpenFullPlayer={(track) => setFullPlayerTrackId(track.id)}
                      onNavigateToProfile={navigateToProfile}
                      onRequireSignIn={openSignInModal}
                    />
                  </Suspense>
                </section>
              )}
                </motion.div>
              </AnimatePresence>
            </ErrorBoundary>
          </main>

          <MemberListSidebar
            members={members}
            onlineKeys={onlineKeys}
            desktopOpen={membersOpen}
            mobileOpen={membersOpen}
            onCloseMobile={() => setMembersOpen(false)}
            isSignedIn={Boolean(user)}
            userId={user?.id ?? null}
            provider={activeProvider}
            profile={profile}
            isTimedOut={timeoutInfo.timedOut}
            onOpenSignIn={openSignInModal}
            onNavigateToProfile={navigateToProfile}
            onTabChange={setRightRailTab}
          />
        </div>
      </div>

        <MiniPlayerBar onJumpToTrack={(id) => jumpToTrack(id)} />

        {user && activeProvider && dropModalOpen ? (
          <Suspense fallback={null}>
            <DropMediaModal
              isOpen={dropModalOpen}
              userId={user.id}
              provider={activeProvider}
              isOwner={profile?.is_owner === true}
              isTimedOut={timeoutInfo.timedOut}
              approvedGenres={approvedGenres}
              defaultMediaType={
                activeMediaTab === 'all' ? 'audio' : activeMediaTab
              }
              onClose={() => setDropModalOpen(false)}
              onTrackCreated={(createdTrack: Track) => {
                const mediaType: MediaType = createdTrack.media_type ?? 'audio';
                const optimisticTrack: TrackWithDetails = {
                  ...createdTrack,
                  media_type: mediaType,
                  genre: createdTrack.genre?.trim() || UNDETERMINED_GENRE,
                  profile: profile
                    ? {
                        id: profile.id,
                        provider: activeProvider,
                        username: profile.username,
                        display_name: profile.display_name,
                        avatar_url: profile.avatar_url,
                        bio: profile.bio,
                        is_owner: profile.is_owner,
                        discord_accent_color: profile.discord_accent_color,
                      }
                    : null,
                  reactions: ALLOWED_REACTION_EMOJIS.map((emoji) => ({
                    emoji,
                    count: 0,
                    reactedByMe: false,
                  })),
                  comments: [],
                };
                setTracks((prev) =>
                  prev.some((t) => t.id === optimisticTrack.id)
                    ? prev
                    : [optimisticTrack, ...prev],
                );
                if (mediaType === 'audio' || mediaType === 'video') {
                  setMediaCounts((prev) => ({
                    ...prev,
                    [mediaType]: prev[mediaType] + 1,
                  }));
                }
                if (profile?.is_owner === true) {
                  void loadApprovedGenres();
                } else {
                  void refreshOwnerPendingCounts();
                }
                const targetTab: FeedMediaFilter =
                  mediaType === 'audio' || mediaType === 'video' ? mediaType : 'all';
                setActiveMediaTab(targetTab);
                setSelectedGenre('all');
                onNavigate({kind: 'tradez', mediaTab: targetTab});
                window.setTimeout(() => {
                  void checkOwnAchievementUnlocks({demos_count: ownTracks.length + 1});
                }, 450);
              }}
            />
          </Suspense>
        ) : null}

        {user && activeProvider && editingTrack ? (
          <Suspense fallback={null}>
            <EditTrackModal
              track={editingTrack}
              userId={user.id}
              provider={activeProvider}
              isOwner={profile?.is_owner === true}
              approvedGenres={approvedGenres}
              onClose={() => setEditingTrack(null)}
              onTrackUpdated={(updated) => {
                setTracks((prev) =>
                  prev.map((t) =>
                    t.id === updated.id
                      ? {
                          ...t,
                          title: updated.title,
                          description: updated.description,
                          genre: updated.genre,
                          ...(updated.cover_theme !== undefined
                            ? {cover_theme: updated.cover_theme}
                            : {}),
                        }
                      : t,
                  ),
                );
                if (profile?.is_owner === true) {
                  void loadApprovedGenres();
                } else {
                  void refreshOwnerPendingCounts();
                }
              }}
            />
          </Suspense>
        ) : null}

        {user && activeProvider && suggestingGenreTrack ? (
          <Suspense fallback={null}>
            <SuggestGenreModal
              track={suggestingGenreTrack}
              userId={user.id}
              provider={activeProvider}
              approvedGenres={approvedGenres}
              onClose={() => setSuggestingGenreTrack(null)}
            />
          </Suspense>
        ) : null}

        {user && activeProvider && (tradeTargetTrack || tradeTargetProfile) ? (
          <Suspense fallback={null}>
            <TradeOfferModal
              isOpen={Boolean(tradeTargetTrack || tradeTargetProfile)}
              targetTrack={tradeTargetTrack}
              targetProfile={tradeTargetProfile}
              userId={user.id}
              provider={activeProvider}
              isOwnerActor={profile?.is_owner === true}
              onClose={() => {
                setTradeTargetTrack(null);
                setTradeTargetProfile(null);
              }}
              onTradeSent={() => {
                void refreshIncomingTrades();
              }}
            />
          </Suspense>
        ) : null}

        {profile?.is_owner === true && moderationTarget ? (
          <Suspense fallback={null}>
            <ModerationModal
              isOpen={Boolean(moderationTarget)}
              target={moderationTarget}
              onClose={() => setModerationTarget(null)}
              onModerated={(result) => {
                void loadMembers();
                if (result.action === 'delete') {
                  setTracks((prev) =>
                    prev.filter(
                      (t) =>
                        !(
                          t.user_id === result.targetUserId &&
                          (t.provider ?? 'google') === result.targetProvider
                        ),
                    ),
                  );
                  if (route.kind === 'public-profile') {
                    onNavigate({kind: 'home'});
                  }
                }
              }}
            />
          </Suspense>
        ) : null}

        {siteFeedbackOpen ? (
          <Suspense fallback={null}>
            <SiteFeedbackModal
              isOpen={siteFeedbackOpen}
              userId={user?.id ?? null}
              provider={activeProvider}
              username={profile?.username ?? null}
              userEmail={user?.email ?? session?.user?.email ?? null}
              onClose={() => setSiteFeedbackOpen(false)}
              onRequireSignIn={openSignInModal}
            />
          </Suspense>
        ) : null}

        {supportModalOpen ? (
          <Suspense fallback={null}>
            <SupportAftlozModal
              isOpen={supportModalOpen}
              onClose={() => setSupportModalOpen(false)}
              onOpenTerms={(section) => onNavigate({kind: 'terms', section})}
            />
          </Suspense>
        ) : null}

        {quickSearchOpen ? (
          <Suspense fallback={null}>
            <QuickJumpModal
              open={quickSearchOpen}
              onClose={() => setQuickSearchOpen(false)}
              tracks={tracks}
              members={members}
              crews={quickSearchCrews}
              isSignedIn={Boolean(user)}
              isOwner={profile?.is_owner === true}
              onNavigate={onNavigate}
              onJumpToTrack={(id) => {
                setSavedOnlyFilter(false);
                jumpToTrack(id);
              }}
              onOpenSavedFeed={() => {
                setActiveMediaTab('all');
                setSelectedGenre('all');
                setSavedOnlyFilter(true);
                onNavigate({kind: 'tradez', mediaTab: 'all'});
              }}
              onOpenSignIn={openSignInModal}
            />
          </Suspense>
        ) : null}

        <AnimatePresence>
          {fullPlayerTrack ? (
            <Suspense fallback={null}>
              <FullPlayerModal
                track={fullPlayerTrack}
                currentUserId={user?.id ?? null}
                currentProvider={activeProvider}
                isOwner={profile?.is_owner === true}
                isTimedOut={timeoutInfo.timedOut}
                allowCommentLikes
                onClose={() => setFullPlayerTrackId(null)}
                onToggleReaction={handleToggleReaction}
                onAddComment={handleAddComment}
                onDeleteComment={handleDeleteComment}
                onToggleCommentLike={handleToggleCommentLike}
                onEditTrack={handleOpenEditTrack}
                onDeleteTrack={handleDeleteTrack}
                onSuggestGenre={handleOpenSuggestGenre}
                onOfferTrade={handleOfferTrade}
                onNavigateToProfile={navigateToProfile}
                onRequireSignIn={openSignInModal}
              />
            </Suspense>
          ) : null}
        </AnimatePresence>

        <ProfilePreviewPopover />

        {!user && signInModalOpen ? (
          <Suspense fallback={null}>
            <SignInModal
              isOpen
              reason={signInReason}
              authError={authError}
              onDismissAuthError={onDismissAuthError}
              onClose={() => setSignInModalOpen(false)}
            />
          </Suspense>
        ) : null}
    </ProfilePopoverProvider>
  );
}
