import {
  ArrowLeftRight,
  ArrowRight,
  Bell,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  CornerDownRight,
  Crown,
  LogIn,
  Megaphone,
  MessageSquare,
  MessageSquarePlus,
  Pause,
  Play,
  ShieldAlert,
  ShieldCheck,
  ShieldX,
  Sparkles,
  Tag,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import {useEffect, useMemo, useRef, useState} from 'react';
import {formatAudioTime, formatRelativeTime} from '../../lib/formatters';
import {getDisplayName, getHandleTag, hasDistinctDisplayName} from '../../lib/profileDisplay';
import {isSafeHttpUrl} from '../../lib/validation';
import {
  groupNotifications,
  isOwnerNotification,
  isOwnerRequestNotification,
} from '../../services/notificationService';
import type {
  DisplayNotificationItem,
  MediaType,
  NotificationRecord,
} from '../../types/database';
import {ProviderBadge} from '../layout/ProviderBadge';
import {SlidingTabPill} from '../layout/MotionPrimitives';
import {UserAvatar} from '../layout/UserAvatar';

type NotificationsPageTab =
  | 'all'
  | 'reactions_comments'
  | 'trades'
  | 'friends'
  | 'crews_genres';

const PAGE_TABS: ReadonlyArray<{id: NotificationsPageTab; label: string}> = [
  {id: 'all', label: 'All'},
  {id: 'reactions_comments', label: 'Reactions & Comments'},
  {id: 'trades', label: 'Trades'},
  {id: 'friends', label: 'Friends'},
  {id: 'crews_genres', label: 'Crew & Genres'},
];

interface NotificationsViewProps {
  isSignedIn: boolean;
  notifications: NotificationRecord[];
  unreadCount: number;
  onMarkRead: (notificationId: string) => Promise<void>;
  onMarkManyRead: (notificationIds: string[]) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
  onDeleteNotification: (notificationId: string) => Promise<void>;
  onDeleteManyNotifications: (notificationIds: string[]) => Promise<void>;
  onDeleteAll: () => Promise<void>;
  onAcceptFriendRequest: (n: NotificationRecord) => Promise<void>;
  onDeclineFriendRequest: (n: NotificationRecord) => Promise<void>;
  onSelectNotification: (n: NotificationRecord) => void;
  onOpenSignIn: (reason?: string) => void;
}

function matchesPageTab(
  n: NotificationRecord,
  tab: NotificationsPageTab,
): boolean {
  if (tab === 'all') return true;
  if (tab === 'reactions_comments') {
    return (
      n.type === 'reaction' ||
      n.type === 'comment' ||
      n.type === 'reply' ||
      n.type === 'comment_like'
    );
  }
  if (tab === 'trades') {
    return (
      n.type === 'trade_offer' ||
      n.type === 'trade_accepted' ||
      n.type === 'trade_declined' ||
      n.type === 'trade_duel_started' ||
      n.type === 'trade_duel_offer' ||
      n.type === 'trade_duel_completed' ||
      n.type === 'trade_fake_report'
    );
  }
  if (tab === 'friends') {
    return (
      n.type === 'friend_request' ||
      n.type === 'friend_accepted' ||
      n.type === 'friend_accept'
    );
  }
  return (
    n.type === 'crew_request' ||
    n.type === 'crew_approved' ||
    n.type === 'crew_rejected' ||
    n.type === 'crew_status' ||
    n.type === 'crew_edit' ||
    n.type === 'genre_request' ||
    n.type === 'genre_suggestion'
  );
}

function formatReactionVerb(rawEmoji?: string): string {
  if (
    !rawEmoji ||
    rawEmoji === 'like' ||
    rawEmoji === '🔥' ||
    rawEmoji === '💯' ||
    rawEmoji === '🎧' ||
    rawEmoji === '⚡'
  ) {
    return 'liked';
  }
  if (
    rawEmoji === 'dislike' ||
    rawEmoji === '😐' ||
    rawEmoji === '💀' ||
    rawEmoji === '🤡'
  ) {
    return 'disliked';
  }
  return `reacted ${rawEmoji} to`;
}

function describeNotification(n: NotificationRecord): {
  headline: string;
  subline?: string;
  badgeLabel?: string;
  badgeTone: 'cyan' | 'violet' | 'green' | 'red' | 'amber' | 'gold' | 'neutral';
} {
  const actorName = getDisplayName(n.actorProfile, '@member');
  const title = n.metadata?.trackTitle ? `"${n.metadata.trackTitle}"` : 'your drop';
  const isOwnerActor = isOwnerNotification(n);

  switch (n.type) {
    case 'reaction': {
      const verb = formatReactionVerb(n.metadata?.emoji);
      return {
        headline: isOwnerActor
          ? `Owner ${actorName} ${verb} ${title}!`
          : `${actorName} ${verb} ${title}`,
        subline: isOwnerActor
          ? `${verb === 'disliked' ? 'Disliked' : 'Liked'} your demo`
          : undefined,
        badgeLabel: isOwnerActor ? 'Owner' : undefined,
        badgeTone: isOwnerActor ? 'gold' : verb === 'disliked' ? 'red' : 'green',
      };
    }
    case 'comment':
      return {
        headline: isOwnerActor
          ? `Owner ${actorName} commented on ${title}!`
          : `${actorName} commented on ${title}`,
        subline: n.metadata?.preview,
        badgeLabel: isOwnerActor ? 'Owner · Post Comment' : 'Post Comment',
        badgeTone: isOwnerActor ? 'gold' : 'cyan',
      };
    case 'reply':
      return {
        headline: isOwnerActor
          ? `Owner ${actorName} replied to your comment!`
          : `${actorName} replied to your comment`,
        subline: n.metadata?.preview,
        badgeLabel: isOwnerActor ? 'Owner · Comment Reply' : 'Comment Reply',
        badgeTone: isOwnerActor ? 'gold' : 'violet',
      };
    case 'comment_like':
      return {
        headline: isOwnerActor
          ? `Owner ${actorName} liked your comment on ${title}!`
          : `${actorName} liked your comment on ${title}`,
        badgeLabel: isOwnerActor ? 'Owner · Comment Like' : 'Comment Like',
        badgeTone: isOwnerActor ? 'gold' : 'green',
      };
    case 'friend_request':
      return {
        headline: `${actorName} sent you a friend request`,
        badgeLabel: 'Friend Request',
        badgeTone: 'cyan',
      };
    case 'friend_accepted':
    case 'friend_accept':
      return {
        headline: `${actorName} accepted your friend request`,
        badgeLabel: 'Friends',
        badgeTone: 'green',
      };
    case 'crew_approved':
      return {
        headline: `Your crew "${n.metadata?.crewName ?? 'Crew'}" was approved!`,
        subline: 'Listed in Community Crew.',
        badgeLabel: 'Crew Approved',
        badgeTone: 'green',
      };
    case 'crew_rejected':
      return {
        headline: `Crew application "${n.metadata?.crewName ?? 'Crew'}" was declined`,
        subline: 'You can submit an updated application anytime in Community Crew.',
        badgeLabel: 'Crew Declined',
        badgeTone: 'red',
      };
    case 'crew_status': {
      const approved = n.metadata?.status === 'approved';
      return {
        headline: approved
          ? `Your crew "${n.metadata?.crewName ?? 'Crew'}" was approved!`
          : `Crew update for "${n.metadata?.crewName ?? 'Crew'}"`,
        subline: n.metadata?.preview,
        badgeLabel: approved ? 'Crew Approved' : 'Crew Declined',
        badgeTone: approved ? 'green' : 'red',
      };
    }
    case 'crew_edit': {
      const approved = n.metadata?.status === 'approved';
      return {
        headline: approved
          ? `Crew edit approved for "${n.metadata?.crewName ?? 'Crew'}"`
          : `Crew edit declined for "${n.metadata?.crewName ?? 'Crew'}"`,
        subline: n.metadata?.preview,
        badgeLabel: approved ? 'Edit Approved' : 'Edit Declined',
        badgeTone: approved ? 'green' : 'red',
      };
    }
    case 'genre_request': {
      const approved = n.metadata?.status === 'approved';
      return {
        headline: approved
          ? `Genre "${n.metadata?.genreName ?? 'Genre'}" was approved!`
          : `Genre request "${n.metadata?.genreName ?? 'Genre'}" was declined`,
        subline: n.metadata?.preview,
        badgeLabel: approved ? 'Genre Approved' : 'Genre Declined',
        badgeTone: approved ? 'green' : 'red',
      };
    }
    case 'genre_suggestion': {
      const approved = n.metadata?.status === 'approved';
      return {
        headline: approved
          ? `Genre tag "${n.metadata?.genreName ?? 'Genre'}" applied!`
          : `Genre suggestion "${n.metadata?.genreName ?? 'Genre'}" declined`,
        subline: n.metadata?.preview,
        badgeLabel: approved ? 'Suggestion Approved' : 'Suggestion Declined',
        badgeTone: approved ? 'green' : 'red',
      };
    }
    case 'trade_offer':
      return {
        headline: n.metadata?.offeredTitle
          ? `${actorName} sent a trade offer "${n.metadata.offeredTitle}" for ${title}`
          : `${actorName} sent you a trade request for ${title}`,
        subline: n.metadata?.preview,
        badgeLabel: 'Trade Request',
        badgeTone: 'cyan',
      };
    case 'trade_duel_started':
      return {
        headline: `${actorName} opened a trade room for ${title}!`,
        subline: 'Open Trades to preview demos and chat.',
        badgeLabel: 'Trade Opened',
        badgeTone: 'cyan',
      };
    case 'trade_duel_offer':
      return {
        headline: `${actorName} sent "${n.metadata?.offeredTitle ?? 'an offer'}" in your trade`,
        subline: `For ${title} — tap to review in the trade room.`,
        badgeLabel: 'New Trade Offer',
        badgeTone: 'amber',
      };
    case 'trade_duel_completed':
      return {
        headline: `Trade completed with ${actorName} for ${title}!`,
        subline: 'Full tracks unlocked in your trade room.',
        badgeLabel: 'Trade Completed',
        badgeTone: 'green',
      };
    case 'trade_accepted':
      return {
        headline: `${actorName} accepted your offer for ${title}!`,
        subline: 'Lock In Demo in the trade room to unlock both full tracks.',
        badgeLabel: 'Offer Accepted',
        badgeTone: 'green',
      };
    case 'trade_declined':
      return {
        headline: `${actorName} declined your trade offer for ${title}`,
        subline: n.metadata?.offeredTitle
          ? `Offered: "${n.metadata.offeredTitle}"`
          : undefined,
        badgeLabel: 'Trade Declined',
        badgeTone: 'red',
      };
    case 'trade_fake_report':
      return {
        headline: `Fake track dispute filed on ${title}`,
        subline:
          n.metadata?.preview ??
          'Owner review in progress — downloads stay locked until resolved.',
        badgeLabel: 'Trade Dispute',
        badgeTone: 'red',
      };
    case 'announcement':
      return {
        headline: n.metadata?.preview
          ? `Site Announcement: ${n.metadata.preview}`
          : 'New site announcement',
        badgeLabel: 'Announcement',
        badgeTone: 'amber',
      };
    case 'site_request':
      return {
        headline: `${actorName} sent a site suggestion`,
        subline: n.metadata?.preview,
        badgeLabel: 'Site Request',
        badgeTone: 'amber',
      };
    default:
      return {
        headline: `${actorName} interacted with your post`,
        badgeTone: 'neutral',
      };
  }
}

function getBadgeStyle(
  tone: 'cyan' | 'violet' | 'green' | 'red' | 'amber' | 'gold' | 'neutral',
): string {
  switch (tone) {
    case 'gold':
      return 'aftloz-owner-badge-rainbow text-[#7A613E] dark:text-[#DFCFAF]';
    case 'green':
      return 'border-[#8BA695]/35 bg-[#8BA695]/10 text-[#5F7C6A] dark:text-[#A9C2B2]';
    case 'red':
      return 'border-[#B87A70]/35 bg-[#B87A70]/10 text-[#8C5249] dark:text-[#D19E95]';
    case 'amber':
      return 'border-[#C9B086]/35 bg-[#C9B086]/10 text-[#7A613E] dark:text-[#DFCFAF]';
    case 'violet':
    case 'cyan':
      return 'border-zinc-300 bg-zinc-100 text-zinc-700 dark:border-white/[0.1] dark:bg-white/[0.05] dark:text-zinc-200';
    default:
      return 'border-zinc-300 bg-zinc-100 text-zinc-700 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-zinc-300';
  }
}

function describeReactionGroup(
  group: Extract<DisplayNotificationItem, {kind: 'reaction_group'}>,
): {headline: string; subline: string} {
  const uniqueActors = new Map<string, string>();
  const uniqueVerbs: string[] = [];

  for (const item of group.items) {
    const key = `${item.actor_id}:${item.actor_provider}`;
    if (!uniqueActors.has(key)) {
      uniqueActors.set(key, getDisplayName(item.actorProfile, '@member'));
    }
    const verb = formatReactionVerb(item.metadata?.emoji);
    if (!uniqueVerbs.includes(verb)) {
      uniqueVerbs.push(verb);
    }
  }

  const verbSummary = uniqueVerbs.join(' & ') || 'rated';
  const titleText = `"${group.trackTitle}"`;

  if (group.hasOwnerActor && group.ownerActorProfile) {
    const ownerName = getDisplayName(group.ownerActorProfile, '@owner');
    if (uniqueActors.size === 1) {
      return {
        headline: `Owner ${ownerName} ${verbSummary} ${titleText}!`,
        subline: `${group.items.length} ratings`,
      };
    }
    return {
      headline: `Owner ${ownerName} + ${uniqueActors.size - 1} others ${verbSummary} ${titleText}`,
      subline: 'Tap to expand',
    };
  }

  if (uniqueActors.size === 1) {
    const soleActor = Array.from(uniqueActors.values())[0];
    return {
      headline: `${soleActor} ${verbSummary} ${titleText}`,
      subline: `${group.items.length} ratings · Tap to view`,
    };
  }

  return {
    headline: `${uniqueActors.size} people ${verbSummary} ${titleText}`,
    subline: `${group.items.length} ratings · Tap to expand`,
  };
}

function describeActivityGroup(
  group: Extract<DisplayNotificationItem, {kind: 'activity_group'}>,
): {headline: string; subline: string; actionLabel: string} {
  const uniqueActors = new Map<string, string>();
  for (const item of group.items) {
    const key = `${item.actor_id}:${item.actor_provider}`;
    if (!uniqueActors.has(key)) {
      uniqueActors.set(key, getDisplayName(item.actorProfile, '@member'));
    }
  }

  const titleText = `"${group.targetTitle}"`;
  const noun =
    group.groupType === 'comment'
      ? 'comments'
      : group.groupType === 'reply'
        ? 'replies'
        : 'trade offers';
  const actionLabel =
    group.groupType === 'trade_duel_offer' ? 'Open trade' : 'View demo';

  if (group.hasOwnerActor && group.ownerActorProfile) {
    const ownerName = getDisplayName(group.ownerActorProfile, '@owner');
    return {
      headline:
        uniqueActors.size === 1
          ? `Owner ${ownerName} sent ${group.items.length} ${noun} on ${titleText}`
          : `Owner ${ownerName} + ${uniqueActors.size - 1} others (${group.items.length} ${noun})`,
      subline: `On ${titleText} · Tap to expand`,
      actionLabel,
    };
  }

  if (uniqueActors.size === 1) {
    const soleActor = Array.from(uniqueActors.values())[0];
    return {
      headline: `${soleActor} sent ${group.items.length} ${noun} on ${titleText}`,
      subline: 'Tap to view activity',
      actionLabel,
    };
  }

  return {
    headline: `${group.items.length} ${noun} on ${titleText}`,
    subline: `${uniqueActors.size} people · Tap to expand`,
    actionLabel,
  };
}

function isIncomingTradePreviewNotification(n: NotificationRecord): boolean {
  return (
    (n.type === 'trade_offer' || n.type === 'trade_duel_offer') &&
    Boolean(n.metadata?.offeredAudioUrl && isSafeHttpUrl(n.metadata.offeredAudioUrl))
  );
}

interface InlineTradeOfferPreviewPlayerProps {
  itemId: string;
  mediaUrl: string;
  mediaType?: MediaType;
  title?: string | null;
  initialDuration?: number | null;
  activePreviewId: string | null;
  onActivate: (id: string | null) => void;
}

function InlineTradeOfferPreviewPlayer({
  itemId,
  mediaUrl,
  mediaType = 'audio',
  title,
  initialDuration = null,
  activePreviewId,
  onActivate,
}: InlineTradeOfferPreviewPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState<number>(
    initialDuration && initialDuration > 0 ? initialDuration : 0,
  );

  const safeUrl = isSafeHttpUrl(mediaUrl) ? mediaUrl : '';

  useEffect(() => {
    if (activePreviewId !== itemId && playing) {
      if (audioRef.current) audioRef.current.pause();
      if (videoRef.current) videoRef.current.pause();
      setPlaying(false);
    }
  }, [activePreviewId, itemId, playing]);

  useEffect(() => {
    return () => {
      if (audioRef.current) audioRef.current.pause();
      if (videoRef.current) videoRef.current.pause();
    };
  }, []);

  if (!safeUrl) return null;

  const togglePlayback = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const el = mediaType === 'video' ? videoRef.current : audioRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
      setPlaying(false);
      onActivate(null);
      return;
    }
    onActivate(itemId);
    try {
      await el.play();
      setPlaying(true);
    } catch {
      setPlaying(false);
    }
  };

  const handleScrub = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const el = mediaType === 'video' ? videoRef.current : audioRef.current;
    if (!el || duration <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const target = ratio * duration;
    el.currentTime = target;
    setCurrentTime(target);
  };

  const pct = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      className="mt-2 rounded-xl border border-[#C9B086]/35 bg-white/80 p-2.5 dark:bg-[#0B0A0E]/90"
    >
      {mediaType === 'video' ? (
        <div className="relative mb-2 overflow-hidden rounded-lg border border-white/[0.08] bg-black">
          <video
            ref={videoRef}
            src={safeUrl}
            playsInline
            preload="none"
            controlsList="nodownload"
            onLoadedMetadata={(e) => {
              const d = e.currentTarget.duration;
              if (Number.isFinite(d) && d > 0) setDuration(d);
            }}
            onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
            onEnded={() => {
              setPlaying(false);
              setCurrentTime(0);
              onActivate(null);
            }}
            onPause={() => setPlaying(false)}
            onPlay={() => {
              onActivate(itemId);
              setPlaying(true);
            }}
            className="max-h-36 w-full object-contain"
          />
        </div>
      ) : (
        <audio
          ref={audioRef}
          src={safeUrl}
          preload="none"
          controlsList="nodownload"
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) setDuration(d);
          }}
          onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
          onEnded={() => {
            setPlaying(false);
            setCurrentTime(0);
            onActivate(null);
          }}
          onPause={() => setPlaying(false)}
          onPlay={() => {
            onActivate(itemId);
            setPlaying(true);
          }}
          className="hidden"
        />
      )}

      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={(e) => void togglePlayback(e)}
          aria-label={playing ? `Pause ${title ?? 'offered demo'}` : `Play ${title ?? 'offered demo'}`}
          className="aftloz-accent-bg flex h-8 w-8 shrink-0 items-center justify-center rounded-lg shadow-sm hover:brightness-110"
        >
          {playing ? (
            <Pause className="h-3.5 w-3.5 fill-current" />
          ) : (
            <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />
          )}
        </button>

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="truncate font-bold text-zinc-900 dark:text-white">
              {title ?? 'Offered Demo'}
            </span>
            <span className="shrink-0 font-mono text-[10px] tabular-nums text-zinc-500 dark:text-zinc-400">
              {formatAudioTime(currentTime)}
              {duration > 0 ? ` / ${formatAudioTime(duration)}` : ''}
            </span>
          </div>
          <div
            role="slider"
            tabIndex={0}
            aria-label="Preview offered demo progress"
            aria-valuemin={0}
            aria-valuemax={Math.round(duration || 20)}
            aria-valuenow={Math.round(currentTime)}
            onClick={handleScrub}
            className="flex h-3 cursor-pointer items-center"
          >
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-white/[0.1]">
              <div
                className="aftloz-accent-bg h-full rounded-full transition-[width] duration-75"
                style={{width: `${pct}%`}}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function NotificationsView({
  isSignedIn,
  notifications,
  unreadCount,
  onMarkRead,
  onMarkManyRead,
  onMarkAllRead,
  onDeleteNotification,
  onDeleteManyNotifications,
  onDeleteAll,
  onAcceptFriendRequest,
  onDeclineFriendRequest,
  onSelectNotification,
  onOpenSignIn,
}: NotificationsViewProps) {
  const [activeTab, setActiveTab] = useState<NotificationsPageTab>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [deletingAll, setDeletingAll] = useState(false);
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);
  const [acceptedNotifIds, setAcceptedNotifIds] = useState<Set<string>>(() => new Set());
  const [dismissedTradeNotifIds, setDismissedTradeNotifIds] = useState<Set<string>>(() => new Set());
  const [expandedGroupIds, setExpandedGroupIds] = useState<Set<string>>(() => new Set());
  const [activePreviewId, setActivePreviewId] = useState<string | null>(null);

  const userNotifications = useMemo(
    () => notifications.filter((n) => !isOwnerRequestNotification(n)),
    [notifications],
  );

  const filtered = useMemo(
    () => userNotifications.filter((n) => matchesPageTab(n, activeTab)),
    [userNotifications, activeTab],
  );

  const displayItems = useMemo(() => groupNotifications(filtered), [filtered]);

  const unreadByTab = useMemo(() => {
    const counts: Record<NotificationsPageTab, number> = {
      all: unreadCount,
      reactions_comments: 0,
      trades: 0,
      friends: 0,
      crews_genres: 0,
    };
    for (const tab of [
      'reactions_comments',
      'trades',
      'friends',
      'crews_genres',
    ] as const) {
      counts[tab] = groupNotifications(
        userNotifications.filter((n) => matchesPageTab(n, tab)),
      ).filter((item) => item.hasUnread).length;
    }
    return counts;
  }, [userNotifications, unreadCount]);

  if (!isSignedIn) {
    return (
      <section aria-label="Notifications" className="mx-auto max-w-3xl">
        <div className="aftloz-card rounded-2xl border border-zinc-200/80 p-8 text-center dark:border-white/[0.08]">
          <Bell className="aftloz-accent-text mx-auto h-9 w-9" aria-hidden="true" />
          <h1 className="mt-3 font-display text-xl font-extrabold text-zinc-900 dark:text-white">
            Sign in for Notifications
          </h1>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            Track reactions, replies, friend requests, crew decisions, and genre tags.
          </p>
          <button
            type="button"
            onClick={() =>
              onOpenSignIn('Sign in with Discord or Google to view notifications.')
            }
            className="aftloz-accent-bg mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 text-xs font-extrabold hover:brightness-110"
          >
            <LogIn className="h-4 w-4" aria-hidden="true" />
            <span>Sign In</span>
          </button>
        </div>
      </section>
    );
  }

  const toggleGroupExpand = (groupId: string) => {
    setExpandedGroupIds((prev) => {
      const next = new Set(prev);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
  };

  const handleMarkAll = async () => {
    if (markingAll || unreadCount === 0) return;
    setMarkingAll(true);
    try {
      await onMarkAllRead();
    } finally {
      setMarkingAll(false);
    }
  };

  const handleDeleteAllConfirm = async () => {
    if (deletingAll || userNotifications.length === 0) return;
    setDeletingAll(true);
    try {
      await onDeleteAll();
      setConfirmDeleteAll(false);
    } finally {
      setDeletingAll(false);
    }
  };

  return (
    <section aria-label="Notifications" className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-2xl font-extrabold tracking-tight text-zinc-900 dark:text-white">
              Notifications
            </h1>
            {unreadCount > 0 ? (
              <span className="rounded-md bg-[#B87A70]/15 px-2 py-0.5 font-mono text-xs font-bold tabular-nums text-[#B87A70]">
                {unreadCount} new
              </span>
            ) : null}
          </div>
          <p className="mt-0.5 text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Reactions, comments, replies, friends, crew updates, and genre results
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {unreadCount > 0 ? (
            <button
              type="button"
              disabled={markingAll}
              onClick={() => void handleMarkAll()}
              className="aftloz-card aftloz-accent-text inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-zinc-200/80 px-3 text-xs font-bold hover:border-[var(--aftloz-accent-border)] disabled:opacity-50 dark:border-white/[0.08]"
            >
              <CheckCheck className="h-4 w-4" aria-hidden="true" />
              <span>Mark all read</span>
            </button>
          ) : null}

          {userNotifications.length > 0 ? (
            confirmDeleteAll ? (
              <div className="flex items-center gap-1.5 rounded-xl border border-[#B87A70]/50 bg-[#B87A70]/10 px-2.5 py-1">
                <button
                  type="button"
                  disabled={deletingAll}
                  onClick={() => void handleDeleteAllConfirm()}
                  className="min-h-[32px] rounded-lg bg-[#B87A70] px-2.5 text-xs font-extrabold text-white hover:brightness-110 disabled:opacity-50"
                >
                  Confirm Clear
                </button>
                <button
                  type="button"
                  disabled={deletingAll}
                  onClick={() => setConfirmDeleteAll(false)}
                  className="min-h-[32px] rounded-lg px-2 text-xs font-semibold text-zinc-600 dark:text-zinc-300"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDeleteAll(true)}
                className="aftloz-card inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-zinc-200/80 px-3 text-xs font-bold text-zinc-600 hover:border-[#B87A70]/50 hover:text-[#B87A70] dark:border-white/[0.08] dark:text-zinc-300"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span>Delete All</span>
              </button>
            )
          ) : null}
        </div>
      </div>

      {/* Filter Tabs */}
      <div
        role="tablist"
        aria-label="Notification categories"
        className="aftloz-card flex flex-wrap items-center gap-1 rounded-2xl border border-zinc-200/80 bg-zinc-100/90 p-1 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)]"
      >
        {PAGE_TABS.map((tab) => {
          const selected = activeTab === tab.id;
          const tabUnread = unreadByTab[tab.id];
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setActiveTab(tab.id)}
              className={`relative inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs font-bold transition-colors whitespace-nowrap ${
                selected
                  ? 'text-zinc-900 dark:text-white'
                  : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
              }`}
            >
              {selected ? (
                <SlidingTabPill
                  layoutId="notif-filter-tab"
                  className="rounded-xl bg-white shadow-sm dark:border dark:border-[var(--aftloz-accent-border)] dark:bg-[var(--aftloz-bg)]"
                />
              ) : null}
              <span className="relative z-10 inline-flex items-center gap-1.5">
                <span>{tab.label}</span>
                {tabUnread > 0 ? (
                  <span className="rounded-md bg-[#B87A70]/15 px-1.5 py-0.5 font-mono text-[10px] font-extrabold tabular-nums text-[#B87A70]">
                    {tabUnread}
                  </span>
                ) : null}
              </span>
            </button>
          );
        })}
      </div>

      {/* Notifications List */}
      {displayItems.length === 0 ? (
        <div className="aftloz-card rounded-2xl border border-zinc-200/80 p-10 text-center dark:border-white/[0.08]">
          <Bell className="mx-auto h-8 w-8 text-zinc-400" aria-hidden="true" />
          <p className="mt-3 font-display text-base font-bold text-zinc-900 dark:text-white">
            {activeTab === 'all'
              ? 'All caught up'
              : activeTab === 'reactions_comments'
                ? 'No reactions or comments yet'
                : activeTab === 'trades'
                  ? 'No trade updates yet'
                  : activeTab === 'friends'
                    ? 'No friend activity yet'
                    : 'No crew or genre updates yet'}
          </p>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            Reactions, replies, friend updates, crews, and genre reviews appear here live.
          </p>
        </div>
      ) : (
        <div className="aftloz-card overflow-hidden rounded-2xl border border-zinc-200/80 divide-y divide-zinc-100 dark:border-white/[0.08] dark:divide-white/[0.06]">
          {displayItems.map((entry) => {
            if (entry.kind === 'reaction_group' && entry.items.length > 1) {
              const {headline, subline} = describeReactionGroup(entry);
              const isExpanded = expandedGroupIds.has(entry.id);
              const leadActor =
                entry.hasOwnerActor && entry.ownerActorProfile
                  ? entry.ownerActorProfile
                  : entry.items[0].actorProfile;

              return (
                <div
                  key={entry.id}
                  className={
                    entry.hasOwnerActor
                      ? 'aftloz-founder-notif bg-gradient-to-r from-[#C9B086]/16 via-[#C9B086]/6 to-transparent ring-1 ring-inset ring-[#C9B086]/45'
                      : entry.hasUnread
                        ? 'bg-[var(--aftloz-accent-soft)]/50'
                        : 'opacity-90'
                  }
                >
                  <div className="flex items-start gap-2 px-4 py-3.5">
                    <button
                      type="button"
                      onClick={() => toggleGroupExpand(entry.id)}
                      aria-expanded={isExpanded}
                      className="flex min-w-0 flex-1 items-start gap-3 text-left"
                    >
                      <UserAvatar
                        username={leadActor?.username}
                        avatarUrl={leadActor?.avatar_url}
                        size="sm"
                        className={`mt-0.5 shrink-0 ${
                          entry.hasOwnerActor ? 'border-[#C9B086]' : ''
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        {entry.hasOwnerActor ? (
                          <span className="aftloz-owner-badge-rainbow mb-1 inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-extrabold text-[#7A613E] dark:text-[#DFCFAF]">
                            <Crown className="h-2.5 w-2.5" aria-hidden="true" />
                            <span>Owner</span>
                            <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                          </span>
                        ) : null}
                        <p className="text-xs font-bold leading-snug text-zinc-900 dark:text-white">
                          {headline}
                        </p>
                        <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                          {subline}
                        </p>
                        <p className="mt-1 font-mono text-[10px] tabular-nums text-zinc-400 dark:text-[#a1a1aa]">
                          {formatRelativeTime(entry.latestCreatedAt)}
                        </p>
                      </div>
                      <div className="mt-1 flex shrink-0 items-center gap-1.5">
                        {entry.hasUnread ? (
                          <span
                            aria-label="Unread"
                            className={`h-2 w-2 rounded-full ${
                              entry.hasOwnerActor
                                ? 'bg-[#C9B086]'
                                : 'bg-[var(--aftloz-accent)]'
                            }`}
                          />
                        ) : null}
                        {isExpanded ? (
                          <ChevronUp className="h-4 w-4 text-zinc-400" />
                        ) : (
                          <ChevronDown className="h-4 w-4 text-zinc-400" />
                        )}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void onDeleteManyNotifications(entry.allIds);
                      }}
                      aria-label="Delete reaction notifications"
                      className="flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-xl text-zinc-400 hover:bg-[#B87A70]/15 hover:text-[#B87A70]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {isExpanded ? (
                    <div className="border-t border-zinc-200/70 bg-zinc-50/80 px-4 py-3 dark:border-white/[0.06] dark:bg-[var(--aftloz-bg)]">
                      <div className="space-y-2">
                        {entry.items.map((child) => {
                          const childName = getDisplayName(child.actorProfile, '@member');
                          const childHandle = getHandleTag(child.actorProfile);
                          const childIsOwner = isOwnerNotification(child);
                          return (
                            <div
                              key={child.id}
                              className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-zinc-200/60 dark:hover:bg-white/[0.05]"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  if (entry.unreadIds.length > 0) {
                                    void onMarkManyRead(entry.unreadIds);
                                  }
                                  onSelectNotification(entry.items[0]);
                                }}
                                className="flex min-w-0 flex-1 items-center gap-2 text-left"
                              >
                                <UserAvatar
                                  username={child.actorProfile?.username}
                                  avatarUrl={child.actorProfile?.avatar_url}
                                  size="xs"
                                />
                                <span className="truncate font-semibold text-zinc-800 dark:text-zinc-200">
                                  {childName}
                                </span>
                                {childHandle && hasDistinctDisplayName(child.actorProfile) ? (
                                  <span className="truncate font-mono text-[10px] text-zinc-400">
                                    {childHandle}
                                  </span>
                                ) : null}
                                <ProviderBadge provider={child.actorProfile?.provider} compact />
                                {childIsOwner ? (
                                  <Crown className="h-3 w-3 shrink-0 text-[#C9B086]" />
                                ) : null}
                                {child.metadata?.emoji === 'dislike' ? (
                                  <ThumbsDown
                                    className="h-3.5 w-3.5 shrink-0 text-[#B87A70]"
                                    aria-label="Disliked"
                                  />
                                ) : (
                                  <ThumbsUp
                                    className="h-3.5 w-3.5 shrink-0 text-[#8BA695]"
                                    aria-label="Liked"
                                  />
                                )}
                              </button>
                              <span className="shrink-0 font-mono text-[10px] tabular-nums text-zinc-400">
                                {formatRelativeTime(child.created_at)}
                              </span>
                            </div>
                          );
                        })}
                      </div>

                      <div className="mt-2.5 flex items-center justify-between border-t border-zinc-200/60 pt-2 dark:border-white/[0.06]">
                        {entry.unreadIds.length > 0 ? (
                          <button
                            type="button"
                            onClick={() => void onMarkManyRead(entry.unreadIds)}
                            className="aftloz-accent-text text-xs font-semibold hover:underline"
                          >
                            Mark group read
                          </button>
                        ) : (
                          <span className="text-[11px] text-zinc-400">Read</span>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            if (entry.unreadIds.length > 0) {
                              void onMarkManyRead(entry.unreadIds);
                            }
                            onSelectNotification(entry.items[0]);
                          }}
                          className="aftloz-accent-bg inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-extrabold hover:brightness-110"
                        >
                          <span>View demo</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            }

            if (entry.kind === 'activity_group' && entry.items.length > 1) {
              const {headline, subline, actionLabel} = describeActivityGroup(entry);
              const isExpanded = expandedGroupIds.has(entry.id);
              const leadActor =
                entry.hasOwnerActor && entry.ownerActorProfile
                  ? entry.ownerActorProfile
                  : entry.items[0].actorProfile;

              return (
                <div
                  key={entry.id}
                  className={
                    entry.hasOwnerActor
                      ? 'aftloz-founder-notif bg-gradient-to-r from-[#C9B086]/16 via-[#C9B086]/6 to-transparent ring-1 ring-inset ring-[#C9B086]/45'
                      : entry.hasUnread
                        ? 'bg-[var(--aftloz-accent-soft)]/50'
                        : 'opacity-90'
                  }
                >
                  <div className="flex items-start gap-2 px-4 py-3.5">
                    <button
                      type="button"
                      onClick={() => toggleGroupExpand(entry.id)}
                      aria-expanded={isExpanded}
                      className="flex min-w-0 flex-1 items-start gap-3 text-left"
                    >
                      <UserAvatar
                        username={leadActor?.username}
                        avatarUrl={leadActor?.avatar_url}
                        size="sm"
                        isOwner={entry.hasOwnerActor}
                        className="mt-0.5 shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        {entry.hasOwnerActor ? (
                          <span className="aftloz-owner-badge-rainbow mb-1 inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-extrabold text-[#7A613E] dark:text-[#DFCFAF]">
                            <Crown className="h-2.5 w-2.5" aria-hidden="true" />
                            <span>Owner</span>
                            <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                          </span>
                        ) : null}
                        <p className="text-xs font-bold leading-snug text-zinc-900 dark:text-white">
                          {headline}
                        </p>
                        <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                          {subline}
                        </p>
                        <p className="mt-1 font-mono text-[10px] tabular-nums text-zinc-400 dark:text-[#a1a1aa]">
                          {formatRelativeTime(entry.latestCreatedAt)}
                        </p>
                      </div>
                      <div className="mt-1 flex shrink-0 items-center gap-1.5">
                        {entry.hasUnread ? (
                          <span
                            aria-label="Unread"
                            className={`h-2 w-2 rounded-full ${
                              entry.hasOwnerActor
                                ? 'bg-[#C9B086]'
                                : 'bg-[var(--aftloz-accent)]'
                            }`}
                          />
                        ) : null}
                        {isExpanded ? (
                          <ChevronUp className="h-4 w-4 text-zinc-400" />
                        ) : (
                          <ChevronDown className="h-4 w-4 text-zinc-400" />
                        )}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void onDeleteManyNotifications(entry.allIds);
                      }}
                      aria-label="Delete grouped notifications"
                      className="flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-xl text-zinc-400 hover:bg-[#B87A70]/15 hover:text-[#B87A70]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {isExpanded ? (
                    <div className="border-t border-zinc-200/70 bg-zinc-50/80 px-4 py-3 dark:border-white/[0.06] dark:bg-[var(--aftloz-bg)]">
                      <div className="space-y-2">
                        {entry.items.map((child) => {
                          const childName = getDisplayName(child.actorProfile, '@member');
                          const childHandle = getHandleTag(child.actorProfile);
                          const childIsOwner = isOwnerNotification(child);
                          const hasInlineTradePreview = isIncomingTradePreviewNotification(child);
                          const detail =
                            child.metadata?.preview ??
                            (child.metadata?.offeredTitle
                              ? `Offered "${child.metadata.offeredTitle}"`
                              : '');
                          return (
                            <div
                              key={child.id}
                              onClick={() => {
                                if (entry.unreadIds.length > 0) {
                                  void onMarkManyRead(entry.unreadIds);
                                }
                                onSelectNotification(child);
                              }}
                              role="button"
                              tabIndex={0}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  if (entry.unreadIds.length > 0) {
                                    void onMarkManyRead(entry.unreadIds);
                                  }
                                  onSelectNotification(child);
                                }
                              }}
                              className={`cursor-pointer rounded-lg px-2.5 py-2 text-xs transition-colors ${
                                hasInlineTradePreview
                                  ? 'border border-[#C9B086]/40 bg-gradient-to-r from-[#C9B086]/10 via-[#C9B086]/4 to-transparent hover:border-[#C9B086]/60'
                                  : 'hover:bg-zinc-200/60 dark:hover:bg-white/[0.05]'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex min-w-0 flex-1 items-start gap-2 text-left">
                                  <UserAvatar
                                    username={child.actorProfile?.username}
                                    avatarUrl={child.actorProfile?.avatar_url}
                                    isOwner={childIsOwner}
                                    size="xs"
                                    className="mt-0.5 shrink-0"
                                  />
                                  <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span
                                        className={`truncate font-semibold ${
                                          childIsOwner
                                            ? 'aftloz-owner-rainbow'
                                            : 'text-zinc-800 dark:text-zinc-200'
                                        }`}
                                      >
                                        {childName}
                                      </span>
                                      {childHandle && hasDistinctDisplayName(child.actorProfile) ? (
                                        <span className="truncate font-mono text-[10px] text-zinc-400">
                                          {childHandle}
                                        </span>
                                      ) : null}
                                      <ProviderBadge provider={child.actorProfile?.provider} compact />
                                      {childIsOwner ? (
                                        <Crown className="h-3 w-3 shrink-0 text-[#C9B086]" />
                                      ) : null}
                                    </div>
                                    {detail ? (
                                      <p className="mt-0.5 line-clamp-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                                        {detail}
                                      </p>
                                    ) : null}
                                  </div>
                                </div>
                                <span className="shrink-0 font-mono text-[10px] tabular-nums text-zinc-400">
                                  {formatRelativeTime(child.created_at)}
                                </span>
                              </div>
                              {hasInlineTradePreview && child.metadata?.offeredAudioUrl ? (
                                <InlineTradeOfferPreviewPlayer
                                  itemId={child.id}
                                  mediaUrl={child.metadata.offeredAudioUrl}
                                  mediaType={child.metadata.offeredMediaType}
                                  title={child.metadata.offeredTitle}
                                  initialDuration={child.metadata.offeredDurationSeconds}
                                  activePreviewId={activePreviewId}
                                  onActivate={setActivePreviewId}
                                />
                              ) : null}
                            </div>
                          );
                        })}
                      </div>

                      <div className="mt-2.5 flex items-center justify-between border-t border-zinc-200/60 pt-2 dark:border-white/[0.06]">
                        {entry.unreadIds.length > 0 ? (
                          <button
                            type="button"
                            onClick={() => void onMarkManyRead(entry.unreadIds)}
                            className="aftloz-accent-text text-xs font-semibold hover:underline"
                          >
                            Mark group read
                          </button>
                        ) : (
                          <span className="text-[11px] text-zinc-400">Read</span>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            if (entry.unreadIds.length > 0) {
                              void onMarkManyRead(entry.unreadIds);
                            }
                            onSelectNotification(entry.items[0]);
                          }}
                          className="aftloz-accent-bg inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-extrabold hover:brightness-110"
                        >
                          <span>{actionLabel}</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            }

            const n =
              entry.kind === 'reaction_group' || entry.kind === 'activity_group'
                ? entry.items[0]
                : entry.notification;
            const {headline, subline, badgeLabel, badgeTone} = describeNotification(n);
            const isFounderVip =
              isOwnerNotification(n) &&
              (n.type === 'reaction' || n.type === 'comment' || n.type === 'reply');
            const isTradeOfferPreview = isIncomingTradePreviewNotification(n);
            const isTradeAcceptedAction =
              n.type === 'trade_accepted' &&
              Boolean(n.metadata?.tradeRoomId) &&
              !dismissedTradeNotifIds.has(n.id);
            const isFriendReq = n.type === 'friend_request' && Boolean(n.friendship_id);
            const busy = busyId === n.id;
            const isAccepted = acceptedNotifIds.has(n.id);

            return (
              <div
                key={n.id}
                onClick={() => {
                  if (!n.is_read) void onMarkRead(n.id);
                  onSelectNotification(n);
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (!n.is_read) void onMarkRead(n.id);
                    onSelectNotification(n);
                  }
                }}
                className={`flex cursor-pointer items-start gap-2 px-4 py-3.5 text-left transition-colors ${
                  isFounderVip
                    ? 'aftloz-founder-notif bg-gradient-to-r from-[#C9B086]/16 via-[#C9B086]/6 to-transparent ring-1 ring-inset ring-[#C9B086]/50'
                    : isTradeOfferPreview
                      ? 'bg-gradient-to-r from-[#C9B086]/12 via-[#C9B086]/5 to-transparent ring-1 ring-inset ring-[#C9B086]/45 hover:from-[#C9B086]/16'
                      : !n.is_read
                        ? 'bg-[var(--aftloz-accent-soft)]/50'
                        : 'opacity-85 hover:bg-zinc-50 dark:hover:bg-white/[0.03]'
                }`}
              >
                <div className="flex min-w-0 flex-1 items-start gap-3 text-left">
                  <UserAvatar
                    username={n.actorProfile?.username}
                    avatarUrl={n.actorProfile?.avatar_url}
                    size="sm"
                    className={`mt-0.5 shrink-0 ${
                      isFounderVip ? 'border-[#C9B086]' : isTradeOfferPreview ? 'border-[#DFCFAF]' : ''
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="mb-1 flex flex-wrap items-center gap-1.5">
                      {badgeLabel ? (
                        <span
                          className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${getBadgeStyle(
                            badgeTone,
                          )}`}
                        >
                          {isFounderVip ? (
                            <Crown className="h-2.5 w-2.5" />
                          ) : n.type === 'trade_fake_report' ? (
                            <ShieldAlert className="h-2.5 w-2.5" />
                          ) : n.type === 'announcement' ? (
                            <Megaphone className="h-2.5 w-2.5" />
                          ) : n.type === 'comment_like' ? (
                            <ThumbsUp className="h-2.5 w-2.5" />
                          ) : n.type === 'trade_offer' ||
                            n.type === 'trade_duel_started' ||
                            n.type === 'trade_duel_offer' ||
                            n.type === 'trade_duel_completed' ? (
                            <ArrowLeftRight className="h-2.5 w-2.5" />
                          ) : n.type === 'site_request' ? (
                            <MessageSquarePlus className="h-2.5 w-2.5" />
                          ) : n.type === 'comment' ? (
                            <MessageSquare className="h-2.5 w-2.5" />
                          ) : n.type === 'reply' ? (
                            <CornerDownRight className="h-2.5 w-2.5" />
                          ) : n.type === 'genre_request' ||
                            n.type === 'genre_suggestion' ? (
                            <Tag className="h-2.5 w-2.5" />
                          ) : badgeTone === 'green' ? (
                            <ShieldCheck className="h-2.5 w-2.5" />
                          ) : badgeTone === 'red' ? (
                            <ShieldX className="h-2.5 w-2.5" />
                          ) : n.type === 'friend_request' ? (
                            <UserPlus className="h-2.5 w-2.5" />
                          ) : null}
                          <span>{badgeLabel}</span>
                        </span>
                      ) : null}
                      <ProviderBadge provider={n.actorProfile?.provider} compact />
                    </div>

                    <p
                      className={`text-xs leading-snug ${
                        !n.is_read || isFounderVip || isTradeOfferPreview
                          ? 'font-bold text-zinc-900 dark:text-white'
                          : 'font-medium text-zinc-600 dark:text-zinc-300'
                      }`}
                    >
                      {headline}
                    </p>
                    {subline ? (
                      <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                        {subline}
                      </p>
                    ) : null}

                    {isTradeOfferPreview && n.metadata?.offeredAudioUrl ? (
                      <>
                        <InlineTradeOfferPreviewPlayer
                          itemId={n.id}
                          mediaUrl={n.metadata.offeredAudioUrl}
                          mediaType={n.metadata.offeredMediaType}
                          title={n.metadata.offeredTitle}
                          initialDuration={n.metadata.offeredDurationSeconds}
                          activePreviewId={activePreviewId}
                          onActivate={setActivePreviewId}
                        />
                        <div className="mt-2 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (!n.is_read) void onMarkRead(n.id);
                              onSelectNotification(n);
                            }}
                            className="aftloz-accent-bg inline-flex min-h-[32px] items-center gap-1.5 rounded-lg px-3 text-[11px] font-extrabold shadow-sm hover:brightness-110"
                          >
                            <ArrowLeftRight className="h-3 w-3" />
                            <span>Open Trade</span>
                          </button>
                        </div>
                      </>
                    ) : null}

                    <p className="mt-1 font-mono text-[10px] tabular-nums text-zinc-400 dark:text-[#a1a1aa]">
                      {formatRelativeTime(n.created_at)}
                    </p>

                    {isTradeAcceptedAction ? (
                      <div className="mt-2 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (!n.is_read) void onMarkRead(n.id);
                            onSelectNotification(n);
                          }}
                          className="aftloz-accent-bg inline-flex min-h-[32px] items-center gap-1.5 rounded-lg px-3 text-[11px] font-extrabold shadow-sm hover:brightness-110"
                        >
                          <ArrowLeftRight className="h-3 w-3" aria-hidden="true" />
                          <span>Enter Room</span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDismissedTradeNotifIds((prev) => new Set(prev).add(n.id));
                            if (!n.is_read) void onMarkRead(n.id);
                          }}
                          className="inline-flex min-h-[32px] items-center rounded-lg border border-zinc-200 px-3 text-[11px] font-semibold text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                        >
                          Later
                        </button>
                      </div>
                    ) : null}

                    {isFriendReq ? (
                      <div className="mt-2 flex items-center gap-2">
                        {isAccepted ? (
                          <span className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[#8BA695]/45 bg-[#8BA695]/15 px-2.5 text-[11px] font-extrabold text-[#5F7C6A] dark:text-[#A9C2B2]">
                            <Check className="h-3 w-3" />
                            <span>Friends</span>
                          </span>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={(e) => {
                                e.stopPropagation();
                                setAcceptedNotifIds((prev) => new Set(prev).add(n.id));
                                setBusyId(n.id);
                                void onAcceptFriendRequest(n)
                                  .catch(() => {
                                    setAcceptedNotifIds((prev) => {
                                      const next = new Set(prev);
                                      next.delete(n.id);
                                      return next;
                                    });
                                  })
                                  .finally(() => setBusyId(null));
                              }}
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[#8BA695] px-3 text-[11px] font-extrabold text-white hover:brightness-110 disabled:opacity-50"
                            >
                              <Check className="h-3 w-3" />
                              <span>Accept</span>
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={(e) => {
                                e.stopPropagation();
                                setBusyId(n.id);
                                void onDeclineFriendRequest(n).finally(() =>
                                  setBusyId(null),
                                );
                              }}
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-zinc-200 px-3 text-[11px] font-semibold text-zinc-600 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                            >
                              <X className="h-3 w-3" />
                              <span>Decline</span>
                            </button>
                          </>
                        )}
                      </div>
                    ) : null}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  {!n.is_read ? (
                    <span
                      aria-label="Unread"
                      className={`h-2 w-2 rounded-full ${
                        isFounderVip || isTradeOfferPreview ? 'bg-[#C9B086]' : 'bg-[var(--aftloz-accent)]'
                      }`}
                    />
                  ) : null}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void onDeleteNotification(n.id);
                    }}
                    aria-label="Delete notification"
                    className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl text-zinc-400 hover:bg-[#B87A70]/15 hover:text-[#B87A70]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
