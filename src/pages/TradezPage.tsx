import type {User} from '@supabase/supabase-js';
import {RefreshCw, Search} from 'lucide-react';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {SignInModal} from '../components/auth/SignInModal';
import {CrewsView} from '../components/crew/CrewsView';
import {DirectMessagesView} from '../components/dm/DirectMessagesView';
import {CreditsView} from '../components/layout/CreditsView';
import {DiscordSidebar} from '../components/layout/DiscordSidebar';
import {ErrorBoundary} from '../components/layout/ErrorBoundary';
import {MemberListSidebar} from '../components/layout/MemberListSidebar';
import {Navbar} from '../components/layout/Navbar';
import {ProfilePreviewPopover} from '../components/profile/ProfilePreviewPopover';
import {ProfileView} from '../components/profile/ProfileView';
import {PublicProfileView} from '../components/profile/PublicProfileView';
import {SettingsView} from '../components/settings/SettingsView';
import {AudioTradezList} from '../components/tradez/AudioTradezList';
import {DropMediaModal} from '../components/tradez/DropMediaModal';
import {VideoSnippetsList} from '../components/tradez/VideoSnippetsList';
import {useAudioPlayer} from '../context/AudioPlayerContext';
import {ProfilePopoverProvider} from '../context/ProfilePopoverContext';
import {useToast} from '../context/ToastContext';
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
  type ReactionEmoji,
  type Track,
  type TrackWithDetails,
} from '../types/database';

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

  const [activeMediaTab, setActiveMediaTab] = useState<MediaType>('audio');
  const [tracks, setTracks] = useState<TrackWithDetails[]>([]);
  const [loadingFeed, setLoadingFeed] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);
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
  const inFlightReactionTracksRef = useRef<Map<string, number>>(new Map());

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
    (
      channel:
        | 'audio'
        | 'video'
        | 'crews'
        | 'messages'
        | 'profile'
        | 'settings'
        | 'credits',
    ) => {
      if (channel === 'audio') {
        setActiveMediaTab('audio');
        onNavigate({kind: 'tradez'});
      } else if (channel === 'video') {
        setActiveMediaTab('video');
        onNavigate({kind: 'tradez'});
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
      onNavigate({kind: 'tradez'});
    },
    [onNavigate],
  );

  const loadFeed = useCallback(
    async (isManualRefresh = false) => {
      if (isManualRefresh) setRefreshing(true);
      else setLoadingFeed(true);
      setFeedError(null);

      try {
        const data = await tradezService.fetchTracksFeed(
          user?.id ?? null,
          activeProvider,
        );
        setTracks(data);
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
    void loadFeed(false);
  }, [loadFeed]);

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
        setTracks((prev) => prev.filter((t) => t.id !== trackId));
      },
      onReactionChange: (trackId) => {
        if (!trackId) return;
        if ((inFlightReactionTracksRef.current.get(trackId) ?? 0) > 0) return;
        void tradezService
          .fetchTrackReactions(trackId, user?.id ?? null, activeProvider)
          .then((freshReactions) => {
            if (!freshReactions) return;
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
  }, [user?.id, activeProvider]);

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
        void refreshNotifications();
      },
    );

    const unsubDm = dmService.subscribeToMessages(user.id, () => {
      void refreshUnreadDms();
    });

    const pollInterval = window.setInterval(() => {
      void refreshNotifications();
      void refreshUnreadDms();
    }, 20000);

    return () => {
      unsubNotif();
      unsubDm();
      window.clearInterval(pollInterval);
    };
  }, [user, activeProvider, refreshNotifications, refreshUnreadDms]);

  const handleMarkNotificationRead = async (id: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? {...n, is_read: true} : n)),
    );
    await notificationService.markAsRead(id);
  };

  const handleMarkManyNotificationsRead = async (ids: string[]) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    setNotifications((prev) =>
      prev.map((n) => (idSet.has(n.id) ? {...n, is_read: true} : n)),
    );
    await notificationService.markManyAsRead(ids);
  };

  const handleMarkAllNotificationsRead = async () => {
    if (!user || !activeProvider) return;
    setNotifications((prev) => prev.map((n) => ({...n, is_read: true})));
    await notificationService.markAllAsRead(user.id, activeProvider);
  };

  const handleClearReadNotifications = async () => {
    if (!user || !activeProvider) return;
    const prevList = notifications;
    setNotifications((prev) => prev.filter((n) => !n.is_read));
    try {
      await notificationService.clearReadNotifications(user.id, activeProvider);
      showSuccess('Cleared read notifications');
    } catch (err) {
      setNotifications(prevList);
      showError('Could not clear notifications', err);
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
      n.type === 'crew_rejected'
    ) {
      onNavigate({kind: 'crews'});
      return;
    }

    if (n.track_id) {
      const foundTrack = tracks.find((t) => t.id === n.track_id);
      const targetMedia: MediaType =
        foundTrack?.media_type ??
        (n.metadata?.mediaType === 'video' ? 'video' : 'audio');

      setActiveMediaTab(targetMedia);
      onNavigate({kind: 'tradez'});
      setHighlightedTrackId(n.track_id);
      if (n.type === 'comment' || n.type === 'reply') {
        setExpandCommentsTrackId(n.track_id);
      }

      window.setTimeout(() => {
        const el = document.getElementById(`track-${n.track_id}`);
        el?.scrollIntoView({behavior: 'smooth', block: 'center'});
      }, 160);

      window.setTimeout(() => {
        setHighlightedTrackId((curr) => (curr === n.track_id ? null : curr));
      }, 4200);
    }
  };

  const counts = useMemo(() => {
    let audio = 0;
    let video = 0;

    for (const item of tracks) {
      if (item.media_type === 'video') video += 1;
      else audio += 1;
    }

    return {audio, video};
  }, [tracks]);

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

  const handleToggleReaction = async (trackId: string, emoji: ReactionEmoji) => {
    if (!user || !activeProvider) {
      openSignInModal('Sign in with Discord or Google to react.');
      return;
    }

    const targetTrack = tracks.find((t) => t.id === trackId);
    const previousTracks = tracks;
    inFlightReactionTracksRef.current.set(
      trackId,
      (inFlightReactionTracksRef.current.get(trackId) ?? 0) + 1,
    );

    setTracks((prev) =>
      prev.map((t) =>
        t.id !== trackId
          ? t
          : {
              ...t,
              reactions: t.reactions.map((r) => {
                if (r.emoji !== emoji) return r;
                const next = !r.reactedByMe;
                return {
                  ...r,
                  reactedByMe: next,
                  count: Math.max(0, r.count + (next ? 1 : -1)),
                };
              }),
            },
      ),
    );

    try {
      await tradezService.toggleReaction(
        trackId,
        user.id,
        activeProvider,
        emoji,
        targetTrack
          ? {
              recipientId: targetTrack.user_id,
              recipientProvider: (targetTrack.provider ??
                targetTrack.profile?.provider ??
                'google') as AuthProviderType,
              trackTitle: targetTrack.title,
              mediaType: targetTrack.media_type,
            }
          : undefined,
      );
    } catch (err) {
      setTracks(previousTracks);
      showError('Reaction failed', err);
    } finally {
      const nextCount = Math.max(
        0,
        (inFlightReactionTracksRef.current.get(trackId) ?? 1) - 1,
      );
      if (nextCount === 0) inFlightReactionTracksRef.current.delete(trackId);
      else inFlightReactionTracksRef.current.set(trackId, nextCount);
    }
  };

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
    setTracks((prev) => prev.filter((t) => t.id !== trackId));

    try {
      await tradezService.deleteTrack(trackId, user.id, activeProvider);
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
            onClearReadNotifications={handleClearReadNotifications}
            onAcceptFriendNotification={handleAcceptFriendNotification}
            onDeclineFriendNotification={handleDeclineFriendNotification}
            onSelectNotification={handleSelectNotification}
          />

          <main className="mx-auto w-full max-w-4xl flex-1 px-4 pt-6 sm:px-6">
            <ErrorBoundary
              resetKey={`${route.kind}:${route.kind === 'public-profile' ? route.username : ''}`}
              onResetRoute={() => onNavigate({kind: 'tradez'})}
            >
              {route.kind === 'public-profile' ? (
                <PublicProfileView
                  username={route.username}
                  currentUser={user}
                  currentProfile={profile}
                  currentProvider={activeProvider}
                  onProfileUpdated={onProfileUpdated}
                  onSignOut={user ? onSignOut : undefined}
                  onOpenDMWithProfile={handleOpenDMWithProfile}
                  onNavigateToProfile={navigateToProfile}
                  onBackHome={() => onNavigate({kind: 'tradez'})}
                  onRequireSignIn={openSignInModal}
                />
              ) : route.kind === 'crews' ? (
                <CrewsView
                  userId={user?.id ?? null}
                  provider={activeProvider}
                  profile={profile}
                  onNavigateToProfile={navigateToProfile}
                  onOpenSignIn={openSignInModal}
                />
              ) : route.kind === 'messages' ? (
                <DirectMessagesView
                  userId={user?.id ?? null}
                  provider={activeProvider}
                  initialPartner={dmPartner}
                  onUnreadCountChange={setUnreadDmsCount}
                  onNavigateToProfile={navigateToProfile}
                  onOpenSignIn={openSignInModal}
                />
              ) : route.kind === 'credits' ? (
                <CreditsView onNavigateToProfile={navigateToProfile} />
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
                  onToggleReaction={handleToggleReaction}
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
                        onClick={() => loadFeed(true)}
                        disabled={refreshing}
                        aria-label="Refresh feed"
                        className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-50 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)] dark:text-zinc-300 dark:hover:bg-zinc-800"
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
                      onRetry={() => void loadFeed(false)}
                      onOpenDrop={handleOpenDrop}
                      onToggleReaction={handleToggleReaction}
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
                      onRetry={() => void loadFeed(false)}
                      onOpenDrop={handleOpenDrop}
                      onToggleReaction={handleToggleReaction}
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

        {user && activeProvider ? (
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
              setActiveMediaTab(mediaType);
              onNavigate({kind: 'tradez'});
            }}
          />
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
