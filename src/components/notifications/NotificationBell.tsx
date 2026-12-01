import {Bell, Check, CheckCheck, X} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import {formatRelativeTime} from '../../lib/formatters';
import type {
  AuthProviderType,
  NotificationRecord,
} from '../../types/database';
import {UserAvatar} from '../layout/UserAvatar';

interface NotificationBellProps {
  isSignedIn: boolean;
  notifications: NotificationRecord[];
  unreadCount: number;
  onMarkRead: (notificationId: string) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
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
        headline: `${actor} requested crew "${n.metadata?.crewName ?? 'Crew'}"`,
        subline: n.metadata?.crewLocation
          ? `${n.metadata.crewLocation}${n.metadata?.preview ? ` — ${n.metadata.preview}` : ''}`
          : n.metadata?.preview,
      };
    default:
      return {headline: `${actor} interacted with your post`};
  }
}

export function NotificationBell({
  isSignedIn,
  notifications,
  unreadCount,
  onMarkRead,
  onMarkAllRead,
  onAcceptFriendRequest,
  onDeclineFriendRequest,
  onSelectNotification,
  onRequireSignIn,
}: NotificationBellProps) {
  const [open, setOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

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

  const handleItemClick = async (item: NotificationRecord) => {
    if (!item.is_read) {
      void onMarkRead(item.id);
    }
    setOpen(false);
    onSelectNotification(item);
  };

  const handleAccept = async (
    e: React.MouseEvent,
    item: NotificationRecord,
  ) => {
    e.stopPropagation();
    setBusyId(item.id);
    try {
      await onAcceptFriendRequest(item);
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
          className="fixed right-3 top-16 z-50 w-[min(23rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl sm:absolute sm:right-0 sm:top-full sm:mt-2 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]"
        >
          <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-[#1f2432]">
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

            {unreadCount > 0 ? (
              <button
                type="button"
                onClick={() => void onMarkAllRead()}
                className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-cyan-700 hover:bg-cyan-500/10 dark:text-[#00F0FF]"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                <span>Mark all read</span>
              </button>
            ) : null}
          </div>

          <div className="max-h-[70vh] divide-y divide-zinc-100 overflow-y-auto dark:divide-zinc-800/80">
            {notifications.length === 0 ? (
              <div className="p-8 text-center">
                <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  No notifications yet
                </p>
                <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                  Reactions, replies, and friend requests appear here.
                </p>
              </div>
            ) : (
              notifications.map((n) => {
                const {headline, subline} = describeNotification(n);
                const isFriendReq =
                  n.type === 'friend_request' && Boolean(n.friendship_id);
                const busy = busyId === n.id;

                return (
                  <div
                    key={n.id}
                    onClick={() => void handleItemClick(n)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        void handleItemClick(n);
                      }
                    }}
                    className={`flex cursor-pointer items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-zinc-50 dark:hover:bg-[var(--aftloz-bg)] ${
                      !n.is_read
                        ? 'bg-[#00F0FF]/[0.05] dark:bg-[#00F0FF]/[0.06]'
                        : ''
                    }`}
                  >
                    <UserAvatar
                      username={n.actorProfile?.username}
                      avatarUrl={n.actorProfile?.avatar_url}
                      size="sm"
                      className="mt-0.5 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold leading-snug text-zinc-900 dark:text-zinc-100">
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
                        </div>
                      ) : null}
                    </div>

                    {!n.is_read ? (
                      <span
                        aria-label="Unread"
                        className="mt-2 h-2 w-2 shrink-0 rounded-full bg-[#00F0FF]"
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
