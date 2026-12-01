import {
  ArrowRight,
  Bell,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  Trash2,
  X,
} from 'lucide-react';
import {useEffect, useMemo, useRef, useState} from 'react';
import {formatRelativeTime} from '../../lib/formatters';
import {groupNotifications} from '../../services/notificationService';
import type {
  AuthProviderType,
  DisplayNotificationItem,
  NotificationRecord,
} from '../../types/database';
import {UserAvatar} from '../layout/UserAvatar';

interface NotificationBellProps {
  isSignedIn: boolean;
  notifications: NotificationRecord[];
  unreadCount: number;
  onMarkRead: (notificationId: string) => Promise<void>;
  onMarkManyRead: (notificationIds: string[]) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
  onClearRead: () => Promise<void>;
  onAcceptFriendRequest: (
    notification: NotificationRecord,
  ) => Promise<void>;
  onDeclineFriendRequest: (
    notification: NotificationRecord,
  ) => Promise<void>;
  onSelectNotification: (notification: NotificationRecord) => void;
  onRequireSignIn: () => void;
}

function describeNotification(n: NotificationRecord): {
  headline: string;
  subline?: string;
} {
  const actor = n.actorProfile?.username
    ? `@${n.actorProfile.username}`
    : '@member';
  const title = n.metadata?.trackTitle
    ? `"${n.metadata.trackTitle}"`
    : 'your drop';

  switch (n.type) {
    case 'reaction':
      return {
        headline: `${actor} reacted ${n.metadata?.emoji ?? ''} to ${title}`,
      };
    case 'comment':
      return {
        headline: `${actor} commented on ${title}`,
        subline: n.metadata?.preview,
      };
    case 'reply':
      return {
        headline: `${actor} replied to your comment`,
        subline: n.metadata?.preview,
      };
    case 'friend_request':
      return {
        headline: `${actor} sent you a friend request`,
      };
    case 'friend_accepted':
      return {
        headline: `${actor} accepted your friend request`,
      };
    case 'crew_request':
      return {
        headline: `${actor} submitted crew application "${n.metadata?.crewName ?? 'Crew'}"`,
        subline: n.metadata?.crewLocation
          ? `${n.metadata.crewLocation}${n.metadata?.preview ? ` — ${n.metadata.preview}` : ''}`
          : n.metadata?.preview,
      };
    case 'crew_approved':
      return {
        headline: `Your crew "${n.metadata?.crewName ?? 'Crew'}" was approved!`,
        subline: 'Welcome to the verified AFTLOZ crew roster.',
      };
    case 'crew_rejected':
      return {
        headline: `Crew application "${n.metadata?.crewName ?? 'Crew'}" was declined`,
        subline: 'You can submit an updated application anytime in Crews.',
      };
    default:
      return {headline: `${actor} interacted with your post`};
  }
}

function describeReactionGroup(
  group: Extract<DisplayNotificationItem, {kind: 'reaction_group'}>,
): {headline: string; subline: string} {
  const uniqueActors = new Map<string, string>();
  const uniqueEmojis: string[] = [];

  for (const item of group.items) {
    const key = `${item.actor_id}:${item.actor_provider}`;
    if (!uniqueActors.has(key)) {
      uniqueActors.set(
        key,
        item.actorProfile?.username ? `@${item.actorProfile.username}` : '@member',
      );
    }
    const emoji = item.metadata?.emoji;
    if (emoji && !uniqueEmojis.includes(emoji)) {
      uniqueEmojis.push(emoji);
    }
  }

  const emojiSummary = uniqueEmojis.slice(0, 4).join(' ');
  const titleText = `"${group.trackTitle}"`;

  if (uniqueActors.size === 1) {
    const soleActor = Array.from(uniqueActors.values())[0];
    return {
      headline: `${soleActor} reacted ${emojiSummary} to ${titleText}`,
      subline: `${group.items.length} reactions · Tap to view`,
    };
  }

  return {
    headline: `${group.items.length} reactions ${emojiSummary} on ${titleText}`,
    subline: `${uniqueActors.size} people · Tap to expand`,
  };
}

export function NotificationBell({
  isSignedIn,
  notifications,
  unreadCount,
  onMarkRead,
  onMarkManyRead,
  onMarkAllRead,
  onClearRead,
  onAcceptFriendRequest,
  onDeclineFriendRequest,
  onSelectNotification,
  onRequireSignIn,
}: NotificationBellProps) {
  const [open, setOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [clearingRead, setClearingRead] = useState(false);
  const [acceptedNotifIds, setAcceptedNotifIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [expandedGroupIds, setExpandedGroupIds] = useState<Set<string>>(
    () => new Set(),
  );
  const containerRef = useRef<HTMLDivElement | null>(null);

  const displayItems = useMemo(
    () => groupNotifications(notifications),
    [notifications],
  );
  const hasReadNotifications = notifications.some((n) => n.is_read);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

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
    group: Extract<DisplayNotificationItem, {kind: 'reaction_group'}>,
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

  const handleClearAll = async () => {
    if (clearingRead) return;
    setClearingRead(true);
    try {
      await onClearRead();
    } finally {
      setClearingRead(false);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={handleBellClick}
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
        aria-expanded={open}
        className="relative flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-zinc-700 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)] dark:text-zinc-200 dark:hover:bg-zinc-800"
      >
        <Bell className="h-4 w-4" aria-hidden="true" />
        {unreadCount > 0 ? (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#FF4D5A] px-1 font-mono text-[10px] font-extrabold tabular-nums text-white shadow">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          role="region"
          aria-label="Notifications"
          className="fixed right-3 top-16 z-50 w-[min(24rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl sm:absolute sm:right-0 sm:top-full sm:mt-2 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 px-4 py-3 dark:border-[#1f2432]">
            <div className="flex items-center gap-2">
              <span className="font-display text-sm font-extrabold text-zinc-900 dark:text-white">
                Notifications
              </span>
              {unreadCount > 0 ? (
                <span className="rounded-md bg-[#FF4D5A]/15 px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums text-[#FF4D5A]">
                  {unreadCount} new
                </span>
              ) : null}
            </div>

            <div className="flex items-center gap-1">
              {unreadCount > 0 ? (
                <button
                  type="button"
                  onClick={() => void onMarkAllRead()}
                  className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-cyan-700 hover:bg-cyan-500/10 dark:text-[#00F0FF]"
                >
                  <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Mark all read</span>
                </button>
              ) : null}

              {hasReadNotifications ? (
                <button
                  type="button"
                  disabled={clearingRead}
                  onClick={() => void handleClearAll()}
                  className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-zinc-500 hover:bg-zinc-100 hover:text-[#FF4D5A] disabled:opacity-50 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-[#FF4D5A]"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Clear All</span>
                </button>
              ) : null}
            </div>
          </div>

          <div className="max-h-[70vh] divide-y divide-zinc-100 overflow-y-auto dark:divide-zinc-800/80">
            {displayItems.length === 0 ? (
              <div className="p-8 text-center">
                <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  No notifications yet
                </p>
                <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                  Reactions, replies, crew updates, and friend requests appear here.
                </p>
              </div>
            ) : (
              displayItems.map((entry) => {
                if (entry.kind === 'reaction_group' && entry.items.length > 1) {
                  const {headline, subline} = describeReactionGroup(entry);
                  const isExpanded = expandedGroupIds.has(entry.id);
                  const leadActor = entry.items[0].actorProfile;

                  return (
                    <div
                      key={entry.id}
                      className={`transition-colors ${
                        entry.hasUnread
                          ? 'border-l-2 border-l-[#00F0FF] bg-[#00F0FF]/[0.07] dark:bg-[#161e2e]'
                          : 'opacity-85'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleGroupExpand(entry.id)}
                        aria-expanded={isExpanded}
                        className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-zinc-50 dark:hover:bg-[var(--aftloz-bg)]"
                      >
                        <UserAvatar
                          username={leadActor?.username}
                          avatarUrl={leadActor?.avatar_url}
                          size="sm"
                          className="mt-0.5 shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <p
                            className={`text-xs leading-snug ${
                              entry.hasUnread
                                ? 'font-bold text-zinc-900 dark:text-white'
                                : 'font-medium text-zinc-600 dark:text-zinc-300'
                            }`}
                          >
                            {headline}
                          </p>
                          <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                            {subline}
                          </p>
                          <p className="mt-1 text-[10px] text-zinc-400 dark:text-zinc-500">
                            {formatRelativeTime(entry.latestCreatedAt)}
                          </p>
                        </div>

                        <div className="mt-1 flex shrink-0 items-center gap-1.5">
                          {entry.hasUnread ? (
                            <span
                              aria-label="Unread"
                              className="h-2 w-2 rounded-full bg-[#00F0FF] shadow-[0_0_8px_rgba(0,240,255,0.9)]"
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
                        <div className="border-t border-zinc-200/70 bg-zinc-50/80 px-4 py-2.5 dark:border-zinc-800 dark:bg-[#0b0e16]">
                          <div className="space-y-2">
                            {entry.items.map((child) => (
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
                                  <span>{child.metadata?.emoji ?? ''}</span>
                                </span>
                                <span className="shrink-0 text-[10px] text-zinc-400">
                                  {formatRelativeTime(child.created_at)}
                                </span>
                              </button>
                            ))}
                          </div>

                          <div className="mt-2.5 flex items-center justify-between border-t border-zinc-200/60 pt-2 dark:border-zinc-800">
                            {entry.unreadIds.length > 0 ? (
                              <button
                                type="button"
                                onClick={() => void onMarkManyRead(entry.unreadIds)}
                                className="text-[11px] font-semibold text-cyan-700 hover:underline dark:text-[#00F0FF]"
                              >
                                Mark group read
                              </button>
                            ) : (
                              <span className="text-[10px] text-zinc-400">Read</span>
                            )}
                            <button
                              type="button"
                              onClick={() => handleGroupJumpToDrop(entry)}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#00F0FF] px-2.5 py-1 text-[11px] font-extrabold text-[#05080d] hover:brightness-110"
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

                const n =
                  entry.kind === 'reaction_group'
                    ? entry.items[0]
                    : entry.notification;
                const {headline, subline} = describeNotification(n);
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
                    className={`flex cursor-pointer items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-zinc-50 dark:hover:bg-[var(--aftloz-bg)] ${
                      !n.is_read
                        ? 'border-l-2 border-l-[#00F0FF] bg-[#00F0FF]/[0.07] dark:bg-[#161e2e]'
                        : 'opacity-75'
                    }`}
                  >
                    <UserAvatar
                      username={n.actorProfile?.username}
                      avatarUrl={n.actorProfile?.avatar_url}
                      size="sm"
                      className="mt-0.5 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p
                        className={`text-xs leading-snug ${
                          !n.is_read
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
                      <p className="mt-1 text-[10px] text-zinc-400 dark:text-zinc-500">
                        {formatRelativeTime(n.created_at)}
                      </p>

                      {isFriendReq ? (
                        <div className="mt-2 flex items-center gap-2">
                          {isAccepted ? (
                            <button
                              type="button"
                              disabled
                              className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-emerald-500/45 bg-emerald-500/15 px-2.5 text-[11px] font-extrabold text-emerald-700 dark:text-emerald-300"
                            >
                              <Check className="h-3 w-3" />
                              <span>Friends ✓</span>
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={(e) => void handleAccept(e, n)}
                                className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-emerald-500 px-2.5 text-[11px] font-extrabold text-white hover:brightness-110 disabled:opacity-50"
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
                        className="mt-2 h-2 w-2 shrink-0 rounded-full bg-[#00F0FF] shadow-[0_0_8px_rgba(0,240,255,0.9)]"
                      />
                    ) : null}
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export type NotificationActorSummary = {
  id: string;
  provider: AuthProviderType;
};
