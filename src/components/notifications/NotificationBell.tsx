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
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {formatAudioTime, formatRelativeTime} from '../../lib/formatters';
import {getDisplayName} from '../../lib/profileDisplay';
import {isSafeHttpUrl} from '../../lib/validation';
import {
  groupNotifications,
  isOwnerNotification,
  isOwnerRequestNotification,
  isSidebarTradeNotification,
} from '../../services/notificationService';
import type {
  AuthProviderType,
  DisplayNotificationItem,
  MediaType,
  NotificationRecord,
} from '../../types/database';
import {UserAvatar} from '../layout/UserAvatar';

export type NotificationFilterTab =
  | 'all'
  | 'reactions'
  | 'comments'
  | 'crews'
  | 'friends';

const FILTER_TABS: ReadonlyArray<{id: NotificationFilterTab; label: string}> = [
  {id: 'all', label: 'All'},
  {id: 'reactions', label: 'Reactions'},
  {id: 'comments', label: 'Comments'},
  {id: 'crews', label: 'Crew & Genres'},
  {id: 'friends', label: 'Friends'},
];

interface NotificationBellProps {
  isSignedIn: boolean;
  notifications: NotificationRecord[];
  unreadCount: number;
  onMarkRead: (notificationId: string) => Promise<void>;
  onMarkManyRead: (notificationIds: string[]) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
  onDeleteAll: () => Promise<void>;
  onAcceptFriendRequest: (
    notification: NotificationRecord,
  ) => Promise<void>;
  onDeclineFriendRequest: (
    notification: NotificationRecord,
  ) => Promise<void>;
  onSelectNotification: (notification: NotificationRecord) => void;
  onViewAll: () => void;
  onRequireSignIn: () => void;
}

function matchesFilterTab(
  n: NotificationRecord,
  tab: NotificationFilterTab,
): boolean {
  if (tab === 'all') return true;
  if (tab === 'reactions') return n.type === 'reaction';
  if (tab === 'comments') {
    return n.type === 'comment' || n.type === 'reply' || n.type === 'comment_like';
  }
  if (tab === 'crews') {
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
  if (tab === 'friends') {
    return (
      n.type === 'friend_request' ||
      n.type === 'friend_accepted' ||
      n.type === 'friend_accept'
    );
  }
  return true;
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
  const actor = getDisplayName(n.actorProfile, '@member');
  const title = n.metadata?.trackTitle
    ? `"${n.metadata.trackTitle}"`
    : 'your drop';
  const isOwnerActor = isOwnerNotification(n);

  switch (n.type) {
    case 'reaction': {
      const verb = formatReactionVerb(n.metadata?.emoji);
      return {
        headline: isOwnerActor
          ? `Owner ${actor} ${verb} ${title}!`
          : `${actor} ${verb} ${title}`,
        subline: isOwnerActor
          ? `${verb === 'disliked' ? 'Disliked' : 'Liked'} your post`
          : undefined,
        badgeLabel: isOwnerActor ? 'Owner' : undefined,
        badgeTone: isOwnerActor ? 'gold' : verb === 'disliked' ? 'red' : 'green',
      };
    }
    case 'comment':
      return {
        headline: isOwnerActor
          ? `Owner ${actor} commented on ${title}!`
          : `${actor} commented on ${title}`,
        subline: n.metadata?.preview,
        badgeLabel: isOwnerActor ? 'Owner · Post Comment' : 'Post Comment',
        badgeTone: isOwnerActor ? 'gold' : 'cyan',
      };
    case 'reply':
      return {
        headline: isOwnerActor
          ? `Owner ${actor} replied to your comment!`
          : `${actor} replied to your comment`,
        subline: n.metadata?.preview,
        badgeLabel: isOwnerActor ? 'Owner · Comment Reply' : 'Comment Reply',
        badgeTone: isOwnerActor ? 'gold' : 'violet',
      };
    case 'comment_like':
      return {
        headline: isOwnerActor
          ? `Owner ${actor} liked your comment on ${title}!`
          : `${actor} liked your comment on ${title}`,
        badgeLabel: isOwnerActor ? 'Owner · Comment Like' : 'Comment Like',
        badgeTone: isOwnerActor ? 'gold' : 'green',
      };
    case 'friend_request':
      return {
        headline: `${actor} sent you a friend request`,
        badgeLabel: 'Friend Request',
        badgeTone: 'cyan',
      };
    case 'friend_accepted':
    case 'friend_accept':
      return {
        headline: `${actor} accepted your friend request`,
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
          ? `Genre "${n.metadata?.genreName ?? 'Genre'}" approved!`
          : `Genre request "${n.metadata?.genreName ?? 'Genre'}" declined`,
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
        badgeLabel: approved ? 'Tag Approved' : 'Tag Declined',
        badgeTone: approved ? 'green' : 'red',
      };
    }
    case 'trade_offer':
      return {
        headline: n.metadata?.offeredTitle
          ? `${actor} sent a trade offer "${n.metadata.offeredTitle}" for ${title}`
          : `${actor} sent you a trade request for ${title}`,
        subline: n.metadata?.preview,
        badgeLabel: 'Trade Request',
        badgeTone: 'cyan',
      };
    case 'trade_duel_started':
      return {
        headline: `${actor} opened a trade room for ${title}!`,
        subline: 'Open Trades to preview demos and chat.',
        badgeLabel: 'Trade Opened',
        badgeTone: 'cyan',
      };
    case 'trade_duel_offer':
      return {
        headline: `${actor} sent "${n.metadata?.offeredTitle ?? 'an offer'}" in your trade`,
        subline: `For ${title} — tap to review in the trade room.`,
        badgeLabel: 'New Trade Offer',
        badgeTone: 'amber',
      };
    case 'trade_duel_completed':
      return {
        headline: `Trade completed with ${actor} for ${title}!`,
        subline: 'Full tracks unlocked in your trade room.',
        badgeLabel: 'Trade Completed',
        badgeTone: 'green',
      };
    case 'trade_accepted':
      return {
        headline: `${actor} accepted your offer for ${title}!`,
        subline: 'Lock In Demo in the trade room to unlock both full tracks.',
        badgeLabel: 'Offer Accepted',
        badgeTone: 'green',
      };
    case 'trade_declined':
      return {
        headline: `${actor} declined your trade offer for ${title}`,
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
        headline: `${actor} sent a site suggestion`,
        subline: n.metadata?.preview,
        badgeLabel: 'Site Request',
        badgeTone: 'amber',
      };
    default:
      return {
        headline: `${actor} interacted with your post`,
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
    group.groupType === 'trade_duel_offer' ? 'Open trade' : 'View drop';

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
      subline: 'Tap to expand',
      actionLabel,
    };
  }

  return {
    headline: `${group.items.length} ${noun} on ${titleText}`,
    subline: `${uniqueActors.size} people · Tap to expand`,
    actionLabel,
  };
}

function isBellTradePreviewNotification(n: NotificationRecord): boolean {
  return (
    (n.type === 'trade_offer' || n.type === 'trade_duel_offer') &&
    Boolean(n.metadata?.offeredAudioUrl && isSafeHttpUrl(n.metadata.offeredAudioUrl))
  );
}

function BellInlineTradePreview({
  itemId,
  mediaUrl,
  mediaType = 'audio',
  title,
  initialDuration = null,
  activePreviewId,
  onActivate,
}: {
  itemId: string;
  mediaUrl: string;
  mediaType?: MediaType;
  title?: string | null;
  initialDuration?: number | null;
  activePreviewId: string | null;
  onActivate: (id: string | null) => void;
}) {
  const mediaRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState<number>(
    initialDuration && initialDuration > 0 ? initialDuration : 0,
  );
  const safeUrl = isSafeHttpUrl(mediaUrl) ? mediaUrl : '';

  useEffect(() => {
    if (activePreviewId !== itemId && playing) {
      mediaRef.current?.pause();
      setPlaying(false);
    }
  }, [activePreviewId, itemId, playing]);

  useEffect(() => {
    return () => {
      mediaRef.current?.pause();
    };
  }, []);

  if (!safeUrl) return null;

  const toggle = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const el = mediaRef.current;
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

  const pct = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      className="mt-2 flex items-center gap-2 rounded-lg border border-[#C9B086]/35 bg-white/80 px-2 py-1.5 dark:bg-[#0B0A0E]/90"
    >
      <audio
        ref={mediaRef}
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
      <button
        type="button"
        onClick={(e) => void toggle(e)}
        aria-label={playing ? `Pause ${title ?? 'offered clip'}` : `Play ${title ?? 'offered clip'}`}
        className="aftloz-accent-bg flex h-6 w-6 shrink-0 items-center justify-center rounded-md hover:brightness-110"
      >
        {playing ? (
          <Pause className="h-3 w-3 fill-current" />
        ) : (
          <Play className="ml-0.5 h-3 w-3 fill-current" />
        )}
      </button>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-1.5 text-[10px]">
          <span className="truncate font-bold text-zinc-900 dark:text-white">
            {mediaType === 'video' ? 'Video: ' : ''}
            {title ?? 'Offered Clip'}
          </span>
          <span className="shrink-0 font-mono text-[9px] tabular-nums text-zinc-500">
            {formatAudioTime(currentTime)}
            {duration > 0 ? `/${formatAudioTime(duration)}` : ''}
          </span>
        </div>
        <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-white/[0.1]">
          <div
            className="aftloz-accent-bg h-full rounded-full transition-[width] duration-75"
            style={{width: `${pct}%`}}
          />
        </div>
      </div>
    </div>
  );
}

export function NotificationBell({
  isSignedIn,
  notifications,
  unreadCount,
  onMarkRead,
  onMarkManyRead,
  onMarkAllRead,
  onDeleteAll,
  onAcceptFriendRequest,
  onDeclineFriendRequest,
  onSelectNotification,
  onViewAll,
  onRequireSignIn,
}: NotificationBellProps) {
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<NotificationFilterTab>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [deletingAll, setDeletingAll] = useState(false);
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);
  const [acceptedNotifIds, setAcceptedNotifIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [dismissedTradeNotifIds, setDismissedTradeNotifIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [expandedGroupIds, setExpandedGroupIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [activePreviewId, setActivePreviewId] = useState<string | null>(null);
  const [panelStyle, setPanelStyle] = useState<{top: number; right: number}>({
    top: 64,
    right: 12,
  });
  const containerRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  const updatePanelPosition = useCallback(() => {
    const btn = buttonRef.current;
    if (!btn || typeof window === 'undefined') return;
    const rect = btn.getBoundingClientRect();
    const padding = 12;
    const top = Math.min(window.innerHeight - 160, Math.max(padding, rect.bottom + 8));
    const preferredRight = window.innerWidth - rect.right;
    const maxRight = Math.max(padding, window.innerWidth - Math.min(416, window.innerWidth - padding * 2) - padding);
    const right = Math.min(maxRight, Math.max(padding, preferredRight));
    setPanelStyle({top, right});
  }, []);

  useEffect(() => {
    if (!open) {
      setActivePreviewId(null);
      setConfirmDeleteAll(false);
    }
  }, [open]);

  const userNotifications = useMemo(
    () =>
      notifications.filter(
        (n) => !isOwnerRequestNotification(n) && !isSidebarTradeNotification(n),
      ),
    [notifications],
  );

  const filteredNotifications = useMemo(
    () => userNotifications.filter((n) => matchesFilterTab(n, activeTab)),
    [userNotifications, activeTab],
  );

  const displayItems = useMemo(
    () => groupNotifications(filteredNotifications),
    [filteredNotifications],
  );

  const unreadByTab = useMemo(() => {
    const counts: Record<NotificationFilterTab, number> = {
      all: unreadCount,
      reactions: 0,
      comments: 0,
      crews: 0,
      friends: 0,
    };
    for (const tab of [
      'reactions',
      'comments',
      'crews',
      'friends',
    ] as const) {
      counts[tab] = groupNotifications(
        userNotifications.filter((n) => matchesFilterTab(n, tab)),
      ).filter((item) => item.hasUnread).length;
    }
    return counts;
  }, [userNotifications, unreadCount]);

  useEffect(() => {
    if (!open) return;
    updatePanelPosition();
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        (!panelRef.current || !panelRef.current.contains(target))
      ) {
        setOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('resize', updatePanelPosition);
    window.addEventListener('scroll', updatePanelPosition, true);
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      window.removeEventListener('resize', updatePanelPosition);
      window.removeEventListener('scroll', updatePanelPosition, true);
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open, updatePanelPosition]);

  const handleBellClick = () => {
    if (!isSignedIn) {
      onRequireSignIn();
      return;
    }
    setOpen((prev) => !prev);
  };

  const handleItemClick = (item: NotificationRecord) => {
    if (!item.is_read) {
      void onMarkRead(item.id);
    }
    setOpen(false);
    onSelectNotification(item);
  };

  const handleGroupJumpToDrop = (
    group: Extract<DisplayNotificationItem, {kind: 'reaction_group' | 'activity_group'}>,
  ) => {
    if (group.unreadIds.length > 0) {
      void onMarkManyRead(group.unreadIds);
    }
    setOpen(false);
    onSelectNotification(group.items[0]);
  };

  const toggleGroupExpand = (groupId: string) => {
    setExpandedGroupIds((prev) => {
      const next = new Set(prev);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
  };

  const handleAccept = async (
    e: React.MouseEvent,
    item: NotificationRecord,
  ) => {
    e.stopPropagation();
    if (acceptedNotifIds.has(item.id) || busyId === item.id) return;
    setAcceptedNotifIds((prev) => new Set(prev).add(item.id));
    setBusyId(item.id);
    try {
      await onAcceptFriendRequest(item);
    } catch {
      setAcceptedNotifIds((prev) => {
        const next = new Set(prev);
        next.delete(item.id);
        return next;
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDecline = async (
    e: React.MouseEvent,
    item: NotificationRecord,
  ) => {
    e.stopPropagation();
    setBusyId(item.id);
    try {
      await onDeclineFriendRequest(item);
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkAllClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (markingAll || unreadCount === 0) return;
    setMarkingAll(true);
    try {
      await onMarkAllRead();
    } finally {
      setMarkingAll(false);
    }
  };

  const handleDeleteAllClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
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
    <div ref={containerRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={handleBellClick}
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
        aria-expanded={open}
        className="relative flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl border border-zinc-200/80 bg-white/70 text-zinc-700 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:border-white/[0.06] dark:bg-[var(--aftloz-surface)] dark:text-zinc-200 dark:hover:border-white/[0.14] dark:hover:bg-white/10 dark:hover:text-white"
      >
        <Bell className="h-4 w-4" aria-hidden="true" />
        {unreadCount > 0 ? (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#B87A70] px-1 font-mono text-[10px] font-extrabold tabular-nums text-white shadow">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        ) : null}
      </button>

      {open && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={panelRef}
              role="region"
              aria-label="Notifications"
              style={{top: panelStyle.top, right: panelStyle.right}}
              className="fixed z-[80] w-[min(23.5rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-zinc-200/80 bg-white shadow-[0_20px_50px_-18px_rgba(0,0,0,0.55)] dark:border-white/[0.09] dark:bg-[#13151A]"
            >
          {/* Minimalist Header */}
          <div className="flex items-center justify-between gap-2 px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="font-display text-sm font-bold tracking-tight text-zinc-900 dark:text-white">
                Notifications
              </span>
              {unreadCount > 0 ? (
                <span className="rounded-md bg-[var(--aftloz-accent-soft)] px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums text-[var(--aftloz-accent)]">
                  {unreadCount}
                </span>
              ) : null}
            </div>

            <div className="flex items-center gap-1.5">
              {unreadCount > 0 ? (
                <button
                  type="button"
                  disabled={markingAll}
                  onClick={(e) => void handleMarkAllClick(e)}
                  className="inline-flex min-h-[30px] items-center gap-1 rounded-lg px-2 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-100 disabled:opacity-50 whitespace-nowrap dark:text-zinc-300 dark:hover:bg-white/[0.06]"
                >
                  <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Mark all read</span>
                </button>
              ) : null}

              {userNotifications.length > 0 ? (
                confirmDeleteAll ? (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={deletingAll}
                      onClick={(e) => void handleDeleteAllClick(e)}
                      className="min-h-[28px] rounded-lg bg-[#B87A70] px-2 text-[11px] font-bold text-white hover:brightness-110 disabled:opacity-50 whitespace-nowrap"
                    >
                      {deletingAll ? 'Clearing...' : 'Confirm'}
                    </button>
                    <button
                      type="button"
                      disabled={deletingAll}
                      onClick={(e) => {
                        e.stopPropagation();
                        setConfirmDeleteAll(false);
                      }}
                      className="min-h-[28px] rounded-lg px-1.5 text-[11px] font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setConfirmDeleteAll(true);
                    }}
                    aria-label="Delete all notifications"
                    className="inline-flex min-h-[30px] items-center gap-1 rounded-lg px-2 text-[11px] font-semibold text-zinc-500 transition-colors hover:bg-[#B87A70]/10 hover:text-[#B87A70] whitespace-nowrap dark:text-zinc-400 dark:hover:text-[#D19E95]"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Delete All</span>
                  </button>
                )
              ) : null}
            </div>
          </div>

          {/* Category Filter Tabs */}
          <div
            role="tablist"
            aria-label="Notification categories"
            className="flex flex-wrap items-center gap-1 border-b border-zinc-200/70 px-3 pb-2.5 dark:border-white/[0.06]"
          >
            {FILTER_TABS.map((tab) => {
              const selected = activeTab === tab.id;
              const tabUnread = unreadByTab[tab.id];
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-lg px-2 text-[11px] font-medium transition-colors whitespace-nowrap ${
                    selected
                      ? 'bg-zinc-900 text-white dark:bg-white/[0.12] dark:text-white'
                      : 'text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800 dark:text-zinc-400 dark:hover:bg-white/[0.05] dark:hover:text-zinc-200'
                  }`}
                >
                  <span>{tab.label}</span>
                  {tabUnread > 0 ? (
                    <span className="font-mono text-[10px] tabular-nums opacity-75">
                      {tabUnread}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          {/* Feed */}
          <div className="max-h-[60vh] divide-y divide-zinc-100/80 overflow-y-auto dark:divide-white/[0.05]">
            {displayItems.length === 0 ? (
              <div className="p-8 text-center">
                <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  {activeTab === 'all'
                    ? 'All caught up'
                    : activeTab === 'reactions'
                      ? 'No reactions yet'
                      : activeTab === 'comments'
                        ? 'No comments or replies yet'
                        : activeTab === 'crews'
                          ? 'No crew or genre updates yet'
                          : 'No friend requests yet'}
                </p>
                <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                  {activeTab === 'all'
                    ? 'Reactions, replies, crew updates, and friend requests appear here.'
                    : activeTab === 'reactions'
                      ? 'Likes and ratings on your drops show up here.'
                      : activeTab === 'comments'
                        ? 'Comments, replies, and comment likes appear here.'
                        : activeTab === 'crews'
                          ? 'Crew approvals and genre tag reviews show up here.'
                          : 'Friend requests and acceptances appear here.'}
                </p>
              </div>
            ) : (
              displayItems.map((entry) => {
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
                      className={`transition-colors ${
                        entry.hasOwnerActor
                          ? 'aftloz-founder-notif bg-gradient-to-r from-[#C9B086]/16 via-[#C9B086]/6 to-transparent ring-1 ring-inset ring-[#C9B086]/45'
                          : entry.hasUnread
                            ? 'bg-[var(--aftloz-accent-soft)]'
                            : 'opacity-85'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleGroupExpand(entry.id)}
                        aria-expanded={isExpanded}
                        className="relative z-10 flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-zinc-50/70 dark:hover:bg-white/[0.03]"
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
                          <p
                            className={`text-xs leading-snug ${
                              entry.hasUnread || entry.hasOwnerActor
                                ? 'font-bold text-zinc-900 dark:text-white'
                                : 'font-medium text-zinc-600 dark:text-zinc-300'
                            }`}
                          >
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

                      {isExpanded ? (
                        <div className="relative z-10 border-t border-zinc-200/70 bg-zinc-50/80 px-4 py-2.5 dark:border-zinc-800 dark:bg-[#0b0e16]">
                          <div className="space-y-2">
                            {entry.items.map((child) => {
                              const childIsOwner = isOwnerNotification(child);
                              return (
                                <button
                                  key={child.id}
                                  type="button"
                                  onClick={() => handleGroupJumpToDrop(entry)}
                                  className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-[11px] hover:bg-zinc-200/60 dark:hover:bg-zinc-800/70"
                                >
                                  <span className="flex min-w-0 items-center gap-2">
                                    <UserAvatar
                                      username={child.actorProfile?.username}
                                      avatarUrl={child.actorProfile?.avatar_url}
                                      size="xs"
                                    />
                                    <span className="truncate font-semibold text-zinc-800 dark:text-zinc-200">
                                      @{child.actorProfile?.username ?? 'member'}
                                    </span>
                                    {childIsOwner ? (
                                      <Crown
                                        className="h-3 w-3 shrink-0 text-[#C9B086]"
                                        aria-label="Owner"
                                      />
                                    ) : null}
                                    {child.metadata?.emoji === 'dislike' ? (
                                      <ThumbsDown
                                        className="h-3 w-3 shrink-0 text-[#B87A70]"
                                        aria-label="Disliked"
                                      />
                                    ) : (
                                      <ThumbsUp
                                        className="h-3 w-3 shrink-0 text-[#8BA695]"
                                        aria-label="Liked"
                                      />
                                    )}
                                  </span>
                                  <span className="shrink-0 font-mono text-[10px] tabular-nums text-zinc-400">
                                    {formatRelativeTime(child.created_at)}
                                  </span>
                                </button>
                              );
                            })}
                          </div>

                          <div className="mt-2.5 flex items-center justify-between border-t border-zinc-200/60 pt-2 dark:border-zinc-800">
                            {entry.unreadIds.length > 0 ? (
                              <button
                                type="button"
                                onClick={() => void onMarkManyRead(entry.unreadIds)}
                                className="text-[11px] font-semibold text-[var(--aftloz-accent)] hover:underline"
                              >
                                Mark group read
                              </button>
                            ) : (
                              <span className="text-[10px] text-zinc-400">Read</span>
                            )}
                            <button
                              type="button"
                              onClick={() => handleGroupJumpToDrop(entry)}
                              className="inline-flex items-center gap-1 rounded-lg bg-[var(--aftloz-accent)] px-2.5 py-1 text-[11px] font-extrabold text-[var(--aftloz-accent-contrast)] hover:brightness-110"
                            >
                              <span>View drop</span>
                              <ArrowRight className="h-3 w-3" />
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
                      className={`transition-colors ${
                        entry.hasOwnerActor
                          ? 'aftloz-founder-notif bg-gradient-to-r from-[#C9B086]/16 via-[#C9B086]/6 to-transparent ring-1 ring-inset ring-[#C9B086]/45'
                          : entry.hasUnread
                            ? 'bg-[var(--aftloz-accent-soft)]'
                            : 'opacity-85'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleGroupExpand(entry.id)}
                        aria-expanded={isExpanded}
                        className="relative z-10 flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-zinc-50/70 dark:hover:bg-white/[0.03]"
                      >
                        <UserAvatar
                          username={leadActor?.username}
                          avatarUrl={leadActor?.avatar_url}
                          isOwner={entry.hasOwnerActor}
                          size="sm"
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
                          <p
                            className={`text-xs leading-snug ${
                              entry.hasUnread || entry.hasOwnerActor
                                ? 'font-bold text-zinc-900 dark:text-white'
                                : 'font-medium text-zinc-600 dark:text-zinc-300'
                            }`}
                          >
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

                      {isExpanded ? (
                        <div className="relative z-10 border-t border-zinc-200/70 bg-zinc-50/80 px-4 py-2.5 dark:border-zinc-800 dark:bg-[#0b0e16]">
                          <div className="space-y-2">
                            {entry.items.map((child) => {
                              const childIsOwner = isOwnerNotification(child);
                              const detail =
                                child.metadata?.preview ??
                                (child.metadata?.offeredTitle
                                  ? `Offered "${child.metadata.offeredTitle}"`
                                  : '');
                              return (
                                <button
                                  key={child.id}
                                  type="button"
                                  onClick={() => handleItemClick(child)}
                                  className="flex w-full items-start justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-[11px] hover:bg-zinc-200/60 dark:hover:bg-zinc-800/70"
                                >
                                  <span className="flex min-w-0 items-start gap-2">
                                    <UserAvatar
                                      username={child.actorProfile?.username}
                                      avatarUrl={child.actorProfile?.avatar_url}
                                      isOwner={childIsOwner}
                                      size="xs"
                                      className="mt-0.5 shrink-0"
                                    />
                                    <span className="min-w-0">
                                      <span className="flex items-center gap-1">
                                        <span
                                          className={`truncate font-semibold ${
                                            childIsOwner
                                              ? 'aftloz-owner-rainbow'
                                              : 'text-zinc-800 dark:text-zinc-200'
                                          }`}
                                        >
                                          {getDisplayName(child.actorProfile, '@member')}
                                        </span>
                                        {childIsOwner ? (
                                          <Crown
                                            className="h-3 w-3 shrink-0 text-[#C9B086]"
                                            aria-label="Owner"
                                          />
                                        ) : null}
                                      </span>
                                      {detail ? (
                                        <span className="mt-0.5 block line-clamp-1 text-[10px] text-zinc-500 dark:text-zinc-400">
                                          {detail}
                                        </span>
                                      ) : null}
                                    </span>
                                  </span>
                                  <span className="shrink-0 font-mono text-[10px] tabular-nums text-zinc-400">
                                    {formatRelativeTime(child.created_at)}
                                  </span>
                                </button>
                              );
                            })}
                          </div>

                          <div className="mt-2.5 flex items-center justify-between border-t border-zinc-200/60 pt-2 dark:border-zinc-800">
                            {entry.unreadIds.length > 0 ? (
                              <button
                                type="button"
                                onClick={() => void onMarkManyRead(entry.unreadIds)}
                                className="text-[11px] font-semibold text-[var(--aftloz-accent)] hover:underline"
                              >
                                Mark group read
                              </button>
                            ) : (
                              <span className="text-[10px] text-zinc-400">Read</span>
                            )}
                            <button
                              type="button"
                              onClick={() => handleGroupJumpToDrop(entry)}
                              className="inline-flex items-center gap-1 rounded-lg bg-[var(--aftloz-accent)] px-2.5 py-1 text-[11px] font-extrabold text-[var(--aftloz-accent-contrast)] hover:brightness-110"
                            >
                              <span>{actionLabel}</span>
                              <ArrowRight className="h-3 w-3" />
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
                const {headline, subline, badgeLabel, badgeTone} =
                  describeNotification(n);
                const isFounderVip =
                  isOwnerNotification(n) &&
                  (n.type === 'reaction' ||
                    n.type === 'comment' ||
                    n.type === 'reply');
                const isTradePreview = isBellTradePreviewNotification(n);
                const isTradeAcceptedAction =
                  n.type === 'trade_accepted' &&
                  Boolean(n.metadata?.tradeRoomId) &&
                  !dismissedTradeNotifIds.has(n.id);
                const isFriendReq =
                  n.type === 'friend_request' && Boolean(n.friendship_id);
                const busy = busyId === n.id;
                const isAccepted = acceptedNotifIds.has(n.id);

                return (
                  <div
                    key={n.id}
                    onClick={() => handleItemClick(n)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleItemClick(n);
                      }
                    }}
                    className={`flex cursor-pointer items-start gap-3 px-4 py-3 text-left transition-colors ${
                      isFounderVip
                        ? `aftloz-founder-notif bg-[#E5B44C]/[0.06] hover:bg-[#E5B44C]/[0.1] ${
                            n.is_read ? 'opacity-80' : ''
                          }`
                        : isTradePreview
                          ? 'bg-[#E5B44C]/[0.05] hover:bg-[#E5B44C]/[0.09]'
                          : !n.is_read
                            ? 'bg-zinc-50/90 hover:bg-zinc-100/80 dark:bg-white/[0.03] dark:hover:bg-white/[0.06]'
                            : 'opacity-75 hover:bg-zinc-50 hover:opacity-100 dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    <UserAvatar
                      username={n.actorProfile?.username}
                      avatarUrl={n.actorProfile?.avatar_url}
                      size="sm"
                      className={`mt-0.5 shrink-0 ${
                        isFounderVip ? 'border-[#C9B086]' : isTradePreview ? 'border-[#DFCFAF]' : ''
                      }`}
                    />
                    <div className="relative z-10 min-w-0 flex-1">
                      {badgeLabel ? (
                        <span
                          className={`mb-1 inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${getBadgeStyle(
                            badgeTone,
                          )}`}
                        >
                          {isFounderVip ? (
                            <Crown className="h-2.5 w-2.5" aria-hidden="true" />
                          ) : n.type === 'trade_fake_report' ? (
                            <ShieldAlert className="h-2.5 w-2.5" aria-hidden="true" />
                          ) : n.type === 'announcement' ? (
                            <Megaphone className="h-2.5 w-2.5" aria-hidden="true" />
                          ) : n.type === 'comment_like' ? (
                            <ThumbsUp className="h-2.5 w-2.5" aria-hidden="true" />
                          ) : n.type === 'trade_offer' ||
                            n.type === 'trade_duel_started' ||
                            n.type === 'trade_duel_offer' ||
                            n.type === 'trade_duel_completed' ? (
                            <ArrowLeftRight className="h-2.5 w-2.5" aria-hidden="true" />
                          ) : n.type === 'site_request' ? (
                            <MessageSquarePlus className="h-2.5 w-2.5" aria-hidden="true" />
                          ) : n.type === 'comment' ? (
                            <MessageSquare className="h-2.5 w-2.5" aria-hidden="true" />
                          ) : n.type === 'reply' ? (
                            <CornerDownRight className="h-2.5 w-2.5" aria-hidden="true" />
                          ) : n.type === 'genre_request' ||
                            n.type === 'genre_suggestion' ? (
                            <Tag className="h-2.5 w-2.5" aria-hidden="true" />
                          ) : badgeTone === 'green' ? (
                            <ShieldCheck className="h-2.5 w-2.5" aria-hidden="true" />
                          ) : badgeTone === 'red' ? (
                            <ShieldX className="h-2.5 w-2.5" aria-hidden="true" />
                          ) : n.type === 'friend_request' ? (
                            <UserPlus className="h-2.5 w-2.5" aria-hidden="true" />
                          ) : null}
                          <span>{badgeLabel}</span>
                        </span>
                      ) : null}

                      <p
                        className={`text-xs leading-snug ${
                          !n.is_read || isFounderVip || isTradePreview
                            ? 'font-bold text-zinc-900 dark:text-white'
                            : 'font-medium text-zinc-600 dark:text-zinc-300'
                        }`}
                      >
                        {headline}
                      </p>
                      {subline ? (
                        <p className="mt-0.5 line-clamp-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                          {subline}
                        </p>
                      ) : null}
                      {isTradePreview && n.metadata?.offeredAudioUrl ? (
                        <BellInlineTradePreview
                          itemId={n.id}
                          mediaUrl={n.metadata.offeredAudioUrl}
                          mediaType={n.metadata.offeredMediaType}
                          title={n.metadata.offeredTitle}
                          initialDuration={n.metadata.offeredDurationSeconds}
                          activePreviewId={activePreviewId}
                          onActivate={setActivePreviewId}
                        />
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
                              handleItemClick(n);
                            }}
                            className="aftloz-accent-bg inline-flex min-h-[30px] items-center gap-1 rounded-lg px-2.5 text-[11px] font-extrabold hover:brightness-110"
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
                            className="inline-flex min-h-[30px] items-center rounded-lg border border-zinc-200 px-2.5 text-[11px] font-semibold text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                          >
                            Later
                          </button>
                        </div>
                      ) : null}

                      {isFriendReq ? (
                        <div className="mt-2 flex items-center gap-2">
                          {isAccepted ? (
                            <button
                              type="button"
                              disabled
                              className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[#8BA695]/45 bg-[#8BA695]/15 px-2.5 text-[11px] font-extrabold text-[#5F7C6A] dark:text-[#A9C2B2]"
                            >
                              <Check className="h-3 w-3" />
                              <span>Friends</span>
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={(e) => void handleAccept(e, n)}
                                className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-[#8BA695] px-2.5 text-[11px] font-extrabold text-white hover:brightness-110 disabled:opacity-50"
                              >
                                <Check className="h-3 w-3" />
                                <span>Accept</span>
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={(e) => void handleDecline(e, n)}
                                className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-zinc-200 px-2.5 text-[11px] font-semibold text-zinc-600 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                              >
                                <X className="h-3 w-3" />
                                <span>Decline</span>
                              </button>
                            </>
                          )}
                        </div>
                      ) : null}
                    </div>

                    {!n.is_read ? (
                      <span
                        aria-label="Unread"
                        className={`mt-2 h-2 w-2 shrink-0 rounded-full ${
                          isFounderVip
                            ? 'bg-[#C9B086]'
                            : 'bg-[var(--aftloz-accent)]'
                        }`}
                      />
                    ) : null}
                  </div>
                );
              })
            )}
          </div>

          <div className="border-t border-zinc-200/70 px-3 py-2 dark:border-white/[0.06]">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onViewAll();
              }}
              className="flex min-h-[34px] w-full items-center justify-center gap-1.5 rounded-xl text-xs font-semibold text-zinc-700 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-white/[0.06] dark:hover:text-white"
            >
              <span>View all notifications</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

export type NotificationActorSummary = {
  id: string;
  provider: AuthProviderType;
};
