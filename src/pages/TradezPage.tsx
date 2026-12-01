import type {User} from '@supabase/supabase-js';
import {Loader2, RefreshCw, Search} from 'lucide-react';
import {lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {SignInModal} from '../components/auth/SignInModal';
import {DirectMessagesView} from '../components/dm/DirectMessagesView';
import {HomeView} from '../components/home/HomeView';
import {DiscordSidebar, type SidebarChannel} from '../components/layout/DiscordSidebar';
import {ErrorBoundary} from '../components/layout/ErrorBoundary';
import {MemberListSidebar} from '../components/layout/MemberListSidebar';
import {Navbar} from '../components/layout/Navbar';
import {ProfilePreviewPopover} from '../components/profile/ProfilePreviewPopover';
import {ProfileView} from '../components/profile/ProfileView';
import {PublicProfileView} from '../components/profile/PublicProfileView';
import {SettingsView} from '../components/settings/SettingsView';
import {AudioTradezList} from '../components/tradez/AudioTradezList';
import {VideoSnippetsList} from '../components/tradez/VideoSnippetsList';
import {useAudioPlayer} from '../context/AudioPlayerContext';
import {ProfilePopoverProvider} from '../context/ProfilePopoverContext';
import {useToast} from '../context/ToastContext';
import {useDebouncedReactions} from '../hooks/useDebouncedReactions';
import type {AppRoute} from '../lib/routing';
import {authService} from '../services/authService';
import {dmService} from '../services/dmService';
import {friendService} from '../services/friendService';
import {buildMemberKey, memberService} from '../services/memberService';
import {
  countUnreadGroupedNotifications,
  notificationService,
} from '../services/notificationService';
import {tradezService} from '../services/tradezService';
import {
  ALLOWED_REACTION_EMOJIS,
  type AuthProviderType,
  type CommentWithProfile,
  type MediaType,
  type MemberProfile,
  type NotificationRecord,
  type Profile,
  type ProfileSummary,
  type Track,
  type TrackWithDetails,
} from '../types/database';

const CrewsView = lazy(() =>
  import('../components/crew/CrewsView').then((m) => ({default: m.CrewsView})),
);
const CreditsView = lazy(() =>
  import('../components/layout/CreditsView').then((m) => ({default: m.CreditsView})),
);
const DropMediaModal = lazy(() =>
  import('../components/tradez/DropMediaModal').then((m) => ({
    default: m.DropMediaModal,
  })),
);

const FEED_PAGE_SIZE = 15;

interface TradezPageProps {
  user: User | null;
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
    <div className="flex min-h-[260px] items-center justify-center rounded-2xl border border-zinc-200 bg-white dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]">
      <Loader2 className="h-6 w-6 animate-spin text-[#00F0FF]" />
    </div>
  );
}

export function TradezPage({
  user,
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
  const {setTrackOrder} = useAudioPlayer();

  const [activeMediaTab, setActiveMediaTab] = useState<MediaType>(
    route.kind === 'tradez' && route.mediaTab ? route.mediaTab : 'audio',
  );
  const [tracks, setTracks] = useState<TrackWithDetails[]>([]);
  const [loadingFeed, setLoadingFeed] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [hasMoreByTab, setHasMoreByTab] = useState<{audio: boolean; video: boolean}>({
    audio: false,
    video: false,
  });
  const [mediaCounts, setMediaCounts] = useState<{audio: number; video: number}>({
    audio: 0,
    video: 0,
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [dropModalOpen, setDropModalOpen] = useState(false);

  const [desktopPanelOpen, setDesktopPanelOpen] = useState(true);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [membersDesktopOpen, setMembersDesktopOpen] = useState(true);
  const [membersMobileOpen, setMembersMobileOpen] = useState(false);

  const [signInModalOpen, setSignInModalOpen] = useState(false);
  const [signInReason, setSignInReason] = useState<string | null>(null);

  // Community state: Members, Online Presence, Notifications, DMs, Highlight
  const [members, setMembers] = useState<MemberProfile[]>([]);
  const [onlineKeys, setOnlineKeys] = useState<Set<string>>(() => new Set());
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [unreadDmsCount, setUnreadDmsCount] = useState(0);
  const [dmPartner, setDmPartner] = useState<ProfileSummary | null>(null);
  const [highlightedTrackId, setHighlightedTrackId] = useState<string | null>(null);
  const [expandCommentsTrackId, setExpandCommentsTrackId] = useState<string | null>(null);

  const tracksRef = useRef<TrackWithDetails[]>([]);
  tracksRef.current = tracks;
  const loadedTabsRef = useRef<Set<MediaType>>(new Set());
  const ignoreNotifRealtimeUntilRef = useRef(0);

  const activeProvider: AuthProviderType | null = useMemo(
    () => (user ? authService.getAuthIdentity(user).provider : null),
    [user],
  );

  const myMemberKey = useMemo(
    () => (user && activeProvider ? buildMemberKey(user.id, activeProvider) : null),
    [user, activeProvider],
  );

  const unreadNotificationsCount = useMemo(
    () => countUnreadGroupedNotifications(notifications),
    [notifications],
  );

  const openSignInModal = useCallback((reason?: string) => {
    setSignInReason(reason ?? null);
    setSignInModalOpen(true);
  }, []);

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

  // Reset loaded tab cache when signed-in identity changes so reactedByMe recalculates
  useEffect(() => {
    loadedTabsRef.current.clear();
  }, [user?.id, activeProvider]);

  // Fetch members directory + subscribe to real-time Supabase Presence ("online-users")
  const loadMembers = useCallback(async () => {
    const list = await memberService.fetchAllMembers();
    setMembers(list);
  }, []);

  useEffect(() => {
    void loadMembers();
  }, [loadMembers, profile?.username, profile?.avatar_url, profile?.is_owner]);

  useEffect(() => {
    const unsubPresence = memberService.subscribeToOnlinePresence(
      myMemberKey,
      setOnlineKeys,
    );
    return unsubPresence;
  }, [myMemberKey]);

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
    setDropModalOpen(true);
  }, [user, openSignInModal]);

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

  const handleSelectChannel = useCallback(
    (channel: SidebarChannel) => {
      if (channel === 'home') {
        onNavigate({kind: 'home'});
      } else if (channel === 'audio') {
        setActiveMediaTab('audio');
        onNavigate({kind: 'tradez', mediaTab: 'audio'});
      } else if (channel === 'video') {
        setActiveMediaTab('video');
        onNavigate({kind: 'tradez', mediaTab: 'video'});
      } else if (channel === 'crews') {
        onNavigate({kind: 'crews'});
      } else if (channel === 'messages') {
        handleOpenDMInbox();
      } else if (channel === 'profile') {
        handleOpenOwnProfile();
      } else if (channel === 'settings') {
        onNavigate({kind: 'settings'});
      } else if (channel === 'credits') {
        onNavigate({kind: 'credits'});
      }
    },
    [handleOpenDMInbox, handleOpenOwnProfile, onNavigate],
  );

  const handleSelectMediaTab = useCallback(
    (tab: MediaType) => {
      setActiveMediaTab(tab);
      onNavigate({kind: 'tradez', mediaTab: tab});
    },
    [onNavigate],
  );

  const loadFeed = useCallback(
    async (tab: MediaType, isManualRefresh = false) => {
      if (isManualRefresh) setRefreshing(true);
      else setLoadingFeed(true);
      setFeedError(null);

      try {
        const [page, remoteCounts] = await Promise.all([
          tradezService.fetchTracksFeedPage({
            currentUserId: user?.id ?? null,
            currentProvider: activeProvider,
            mediaType: tab,
            limit: FEED_PAGE_SIZE,
            offset: 0,
          }),
          tradezService.fetchMediaCounts().catch(() => null),
        ]);

        loadedTabsRef.current.add(tab);
        setTracks((prev) => {
          const otherTabTracks = prev.filter((t) => t.media_type !== tab);
          const merged = [...page.tracks, ...otherTabTracks];
          merged.sort(
            (a, b) =>
              new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
          );
          return merged;
        });
        setHasMoreByTab((prev) => ({...prev, [tab]: page.hasMore}));
        if (remoteCounts) {
          setMediaCounts(remoteCounts);
        }
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to load Tradez feed.';
        setFeedError(msg);
        if (isManualRefresh) showError('Could not load Tradez', msg);
      } finally {
        setLoadingFeed(false);
        setRefreshing(false);
      }
    },
    [user?.id, activeProvider, showError],
  );

  useEffect(() => {
    if (!loadedTabsRef.current.has(activeMediaTab)) {
      void loadFeed(activeMediaTab, false);
    }
  }, [activeMediaTab, loadFeed, user?.id, activeProvider]);

  const handleLoadMore = useCallback(async () => {
    if (loadingMore || !hasMoreByTab[activeMediaTab]) return;
    setLoadingMore(true);
    const offset = tracksRef.current.filter(
      (t) => t.media_type === activeMediaTab,
    ).length;

    try {
      const page = await tradezService.fetchTracksFeedPage({
        currentUserId: user?.id ?? null,
        currentProvider: activeProvider,
        mediaType: activeMediaTab,
        limit: FEED_PAGE_SIZE,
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
  }, [loadingMore, hasMoreByTab, activeMediaTab, user?.id, activeProvider, showError]);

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
          prev.map((t) => (t.id === partial.id ? {...t, ...partial} : t)),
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

  useEffect(() => {
    if (!user || !activeProvider) {
      setNotifications([]);
      setUnreadDmsCount(0);
      return;
    }

    void refreshNotifications();
    void refreshUnreadDms();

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

    const pollInterval = window.setInterval(() => {
      if (Date.now() >= ignoreNotifRealtimeUntilRef.current) {
        void refreshNotifications();
      }
      void refreshUnreadDms();
    }, 25000);

    return () => {
      unsubNotif();
      unsubDm();
      window.clearInterval(pollInterval);
    };
  }, [user, activeProvider, refreshNotifications, refreshUnreadDms]);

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
    const prevList = notifications;
    ignoreNotifRealtimeUntilRef.current = Date.now() + 2500;
    setNotifications((prev) => prev.map((n) => ({...n, is_read: true})));
    try {
      await notificationService.markAllAsRead(user.id, activeProvider);
    } catch (err) {
      setNotifications(prevList);
      showError('Could not mark notifications read', err);
    }
  };

  const handleDeleteAllNotifications = async () => {
    if (!user || !activeProvider) return;
    const prevList = notifications;
    ignoreNotifRealtimeUntilRef.current = Date.now() + 2500;
    setNotifications([]);
    try {
      await notificationService.deleteAllNotifications(user.id, activeProvider);
      showSuccess('Notifications cleared');
    } catch (err) {
      setNotifications(prevList);
      showError('Could not delete notifications', err);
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

  const handleSelectNotification = (n: NotificationRecord) => {
    if (n.type === 'friend_request' || n.type === 'friend_accepted') {
      if (n.actorProfile?.username) {
        navigateToProfile(n.actorProfile.username);
      } else {
        handleOpenOwnProfile();
      }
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
      const targetTrackId = n.track_id;
      const foundTrack = tracks.find((t) => t.id === targetTrackId);
      const targetMedia: MediaType =
        foundTrack?.media_type ??
        (n.metadata?.mediaType === 'video' ? 'video' : 'audio');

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

      setActiveMediaTab(targetMedia);
      onNavigate({kind: 'tradez', mediaTab: targetMedia});
      setHighlightedTrackId(targetTrackId);
      if (n.type === 'comment' || n.type === 'reply') {
        setExpandCommentsTrackId(targetTrackId);
      }

      window.setTimeout(() => {
        const el = document.getElementById(`track-${targetTrackId}`);
        el?.scrollIntoView({behavior: 'smooth', block: 'center'});
      }, 240);

      window.setTimeout(() => {
        setHighlightedTrackId((curr) => (curr === targetTrackId ? null : curr));
      }, 4200);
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

  const filteredTracks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tracks.filter((t) => {
      if (t.media_type !== activeMediaTab) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        (t.description?.toLowerCase().includes(q) ?? false) ||
        (t.profile?.username?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [tracks, activeMediaTab, searchQuery]);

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
      setTrackOrder(filteredTracks.map((t) => t.id));
    }
  }, [route.kind, filteredTracks, ownTracks, setTrackOrder]);

  const handleAddComment = async (
    trackId: string,
    body: string,
    replyTarget?: {
      parentId: string;
      username: string;
      recipientId?: string;
      recipientProvider?: AuthProviderType;
    } | null,
  ) => {
    if (!user || !profile || !activeProvider) {
      openSignInModal('Sign in with Discord or Google to comment.');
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
      );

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
      await tradezService.deleteComment(commentId, user.id, activeProvider);
      showSuccess('Comment deleted');
    } catch (err) {
      setTracks(previousTracks);
      showError('Could not delete comment', err);
    }
  };

  const handleDeleteTrack = async (trackId: string) => {
    if (!user || !activeProvider) return;
    const previousTracks = tracks;
    const target = tracks.find((t) => t.id === trackId);
    setTracks((prev) => prev.filter((t) => t.id !== trackId));

    try {
      await tradezService.deleteTrack(trackId, user.id, activeProvider);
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
      onNavigateToProfile={navigateToProfile}
      onOpenDMWithProfile={handleOpenDMWithProfile}
      onRequireSignIn={openSignInModal}
    >
      <div className="flex min-h-screen bg-zinc-50 text-zinc-900 dark:bg-[var(--aftloz-bg)] dark:text-zinc-100">
        <DiscordSidebar
          user={user}
          profile={profile}
          provider={activeProvider}
          route={route}
          activeMediaTab={activeMediaTab}
          audioCount={counts.audio}
          videoCount={counts.video}
          unreadDmsCount={unreadDmsCount}
          desktopPanelOpen={desktopPanelOpen}
          mobileDrawerOpen={mobileDrawerOpen}
          onCloseMobileDrawer={() => setMobileDrawerOpen(false)}
          onSelectChannel={handleSelectChannel}
          onOpenSignIn={openSignInModal}
          onSignOut={onSignOut}
        />

        <div className="flex min-w-0 flex-1 flex-col pb-24 md:pb-12">
          <Navbar
            isSignedIn={Boolean(user)}
            route={route}
            activeMediaTab={activeMediaTab}
            desktopPanelOpen={desktopPanelOpen}
            membersDesktopOpen={membersDesktopOpen}
            onlineCount={onlineCount}
            notifications={notifications}
            unreadNotificationsCount={unreadNotificationsCount}
            unreadDmsCount={unreadDmsCount}
            onToggleDesktopPanel={() => setDesktopPanelOpen((prev) => !prev)}
            onToggleMembersDesktop={() => setMembersDesktopOpen((prev) => !prev)}
            onOpenMobileDrawer={() => setMobileDrawerOpen(true)}
            onOpenMembersMobile={() => setMembersMobileOpen(true)}
            onSelectMediaTab={handleSelectMediaTab}
            onNavigate={onNavigate}
            onOpenDrop={handleOpenDrop}
            onOpenProfile={handleOpenOwnProfile}
            onOpenDMs={handleOpenDMInbox}
            onOpenSignIn={openSignInModal}
            onMarkNotificationRead={handleMarkNotificationRead}
            onMarkManyNotificationsRead={handleMarkManyNotificationsRead}
            onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
            onDeleteAllNotifications={handleDeleteAllNotifications}
            onAcceptFriendNotification={handleAcceptFriendNotification}
            onDeclineFriendNotification={handleDeclineFriendNotification}
            onSelectNotification={handleSelectNotification}
          />

          <main className="mx-auto w-full max-w-4xl flex-1 px-4 pt-6 sm:px-6">
            <ErrorBoundary
              resetKey={`${route.kind}:${route.kind === 'public-profile' ? route.username : ''}`}
              onResetRoute={() => onNavigate({kind: 'home'})}
            >
              {route.kind === 'home' ? (
                <HomeView
                  isSignedIn={Boolean(user)}
                  audioCount={counts.audio}
                  videoCount={counts.video}
                  onNavigate={onNavigate}
                  onOpenSignIn={openSignInModal}
                />
              ) : route.kind === 'public-profile' ? (
                <PublicProfileView
                  username={route.username}
                  currentUser={user}
                  currentProfile={profile}
                  currentProvider={activeProvider}
                  onProfileUpdated={onProfileUpdated}
                  onSignOut={user ? onSignOut : undefined}
                  onOpenDMWithProfile={handleOpenDMWithProfile}
                  onNavigateToProfile={navigateToProfile}
                  onBackHome={() => onNavigate({kind: 'tradez', mediaTab: 'audio'})}
                  onRequireSignIn={openSignInModal}
                />
              ) : route.kind === 'crews' ? (
                <Suspense fallback={<LazyTabFallback />}>
                  <CrewsView
                    userId={user?.id ?? null}
                    provider={activeProvider}
                    profile={profile}
                    onNavigateToProfile={navigateToProfile}
                    onOpenSignIn={openSignInModal}
                  />
                </Suspense>
              ) : route.kind === 'messages' ? (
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
              ) : route.kind === 'credits' ? (
                <Suspense fallback={<LazyTabFallback />}>
                  <CreditsView onNavigateToProfile={navigateToProfile} />
                </Suspense>
              ) : route.kind === 'settings' ? (
                <SettingsView
                  user={user}
                  profile={profile}
                  provider={activeProvider}
                  onAccountDeleted={onAccountDeleted}
                  onOpenSignIn={openSignInModal}
                />
              ) : route.kind === 'profile' && user && profile ? (
                <ProfileView
                  profile={profile}
                  tracks={ownTracks}
                  loadingTracks={loadingFeed}
                  currentUser={user}
                  currentProvider={activeProvider}
                  isOwnProfile
                  onProfileUpdated={onProfileUpdated}
                  onSignOut={onSignOut}
                  onOpenDMWithProfile={handleOpenDMWithProfile}
                  onToggleReaction={toggleReaction}
                  onAddComment={handleAddComment}
                  onDeleteComment={handleDeleteComment}
                  onDeleteTrack={handleDeleteTrack}
                  onNavigateToProfile={navigateToProfile}
                  onRequireSignIn={openSignInModal}
                />
              ) : (
                <section
                  aria-label={
                    activeMediaTab === 'video' ? 'Video Snippets feed' : 'Audio Trades feed'
                  }
                  className="min-w-0 space-y-5"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h1 className="font-display text-2xl font-extrabold tracking-tight text-zinc-900 dark:text-white">
                        {activeMediaTab === 'video' ? 'Video Snippets' : 'Audio Trades'}
                      </h1>
                      <p className="mt-0.5 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                        All For The Love Of Zounds
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="relative flex-1 sm:w-60 sm:flex-initial">
                        <Search
                          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
                          aria-hidden="true"
                        />
                        <input
                          type="search"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Search title or @handle..."
                          aria-label="Search title or handle"
                          className="min-h-[44px] w-full rounded-xl border border-zinc-200 bg-white pl-9 pr-3 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#00F0FF] focus:outline-none dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)] dark:text-zinc-100 dark:placeholder:text-zinc-500"
                        />
                      </div>

                      <button
                        type="button"
                        onClick={() => void loadFeed(activeMediaTab, true)}
                        disabled={refreshing}
                        aria-label="Refresh feed"
                        className="aftloz-touch flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-50 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)] dark:text-zinc-300 dark:hover:bg-zinc-800"
                      >
                        <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
                      </button>
                    </div>
                  </div>

                  {activeMediaTab === 'audio' ? (
                    <AudioTradezList
                      tracks={filteredTracks}
                      loading={loadingFeed}
                      error={feedError}
                      searchQuery={searchQuery}
                      currentUserId={user?.id ?? null}
                      currentProvider={activeProvider}
                      highlightedTrackId={highlightedTrackId}
                      expandCommentsTrackId={expandCommentsTrackId}
                      hasMore={hasMoreByTab.audio}
                      loadingMore={loadingMore}
                      onLoadMore={() => void handleLoadMore()}
                      onRetry={() => void loadFeed('audio', false)}
                      onOpenDrop={handleOpenDrop}
                      onToggleReaction={toggleReaction}
                      onAddComment={handleAddComment}
                      onDeleteComment={handleDeleteComment}
                      onDeleteTrack={handleDeleteTrack}
                      onNavigateToProfile={navigateToProfile}
                      onRequireSignIn={openSignInModal}
                    />
                  ) : (
                    <VideoSnippetsList
                      tracks={filteredTracks}
                      loading={loadingFeed}
                      error={feedError}
                      searchQuery={searchQuery}
                      currentUserId={user?.id ?? null}
                      currentProvider={activeProvider}
                      highlightedTrackId={highlightedTrackId}
                      expandCommentsTrackId={expandCommentsTrackId}
                      hasMore={hasMoreByTab.video}
                      loadingMore={loadingMore}
                      onLoadMore={() => void handleLoadMore()}
                      onRetry={() => void loadFeed('video', false)}
                      onOpenDrop={handleOpenDrop}
                      onToggleReaction={toggleReaction}
                      onAddComment={handleAddComment}
                      onDeleteComment={handleDeleteComment}
                      onDeleteTrack={handleDeleteTrack}
                      onNavigateToProfile={navigateToProfile}
                      onRequireSignIn={openSignInModal}
                    />
                  )}
                </section>
              )}
            </ErrorBoundary>
          </main>
        </div>

        <MemberListSidebar
          members={members}
          onlineKeys={onlineKeys}
          desktopOpen={membersDesktopOpen}
          mobileOpen={membersMobileOpen}
          onCloseMobile={() => setMembersMobileOpen(false)}
        />

        {user && activeProvider && dropModalOpen ? (
          <Suspense fallback={null}>
            <DropMediaModal
              isOpen={dropModalOpen}
              userId={user.id}
              provider={activeProvider}
              defaultMediaType={activeMediaTab}
              onClose={() => setDropModalOpen(false)}
              onTrackCreated={(createdTrack: Track) => {
                const mediaType: MediaType = createdTrack.media_type ?? activeMediaTab;
                const optimisticTrack: TrackWithDetails = {
                  ...createdTrack,
                  media_type: mediaType,
                  profile: profile
                    ? {
                        id: profile.id,
                        provider: activeProvider,
                        username: profile.username,
                        avatar_url: profile.avatar_url,
                        bio: profile.bio,
                        is_owner: profile.is_owner,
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
                setMediaCounts((prev) => ({
                  ...prev,
                  [mediaType]: prev[mediaType] + 1,
                }));
                setActiveMediaTab(mediaType);
                onNavigate({kind: 'tradez', mediaTab: mediaType});
              }}
            />
          </Suspense>
        ) : null}

        <ProfilePreviewPopover />

        <SignInModal
          isOpen={!user && signInModalOpen}
          reason={signInReason}
          authError={authError}
          onDismissAuthError={onDismissAuthError}
          onClose={() => setSignInModalOpen(false)}
        />
      </div>
    </ProfilePopoverProvider>
  );
}
