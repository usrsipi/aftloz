import type {User} from '@supabase/supabase-js';
import {
  ArrowLeftRight,
  Crown,
  Home,
  LogIn,
  Menu,
  MessageCircle,
  MessageSquarePlus,
  Music2,
  PanelLeft,
  Users,
} from 'lucide-react';
import type {AppRoute} from '../../lib/routing';
import type {AuthProviderType, NotificationRecord, Profile} from '../../types/database';
import {NotificationBell} from '../notifications/NotificationBell';
import {AftlozLogo} from './AftlozLogo';
import {UserAvatar} from './UserAvatar';

interface NavbarProps {
  user: User | null;
  profile: Profile | null;
  provider: AuthProviderType | null;
  route: AppRoute;
  desktopPanelOpen: boolean;
  membersOpen: boolean;
  onlineCount: number;
  notifications: NotificationRecord[];
  unreadNotificationsCount: number;
  unreadDmsCount: number;
  ownerPendingCount: number;
  onToggleDesktopPanel: () => void;
  onToggleMembers: () => void;
  onOpenMobileDrawer: () => void;
  onNavigate: (route: AppRoute) => void;
  onOpenDrop: () => void;
  onOpenProfile: () => void;
  onOpenDMs: () => void;
  onOpenSignIn: (reason?: string) => void;
  onOpenSiteFeedback: () => void;
  onSignOut: () => Promise<void>;
  onMarkNotificationRead: (id: string) => Promise<void>;
  onMarkManyNotificationsRead: (ids: string[]) => Promise<void>;
  onMarkAllNotificationsRead: () => Promise<void>;
  onDeleteAllNotifications: () => Promise<void>;
  onAcceptFriendNotification: (n: NotificationRecord) => Promise<void>;
  onDeclineFriendNotification: (n: NotificationRecord) => Promise<void>;
  onSelectNotification: (n: NotificationRecord) => void;
}

export function Navbar({
  user,
  profile,
  route,
  desktopPanelOpen,
  membersOpen,
  onlineCount,
  notifications,
  unreadNotificationsCount,
  unreadDmsCount,
  ownerPendingCount,
  onToggleDesktopPanel,
  onToggleMembers,
  onOpenMobileDrawer,
  onNavigate,
  onOpenDrop,
  onOpenProfile,
  onOpenDMs,
  onOpenSignIn,
  onOpenSiteFeedback,
  onMarkNotificationRead,
  onMarkManyNotificationsRead,
  onMarkAllNotificationsRead,
  onDeleteAllNotifications,
  onAcceptFriendNotification,
  onDeclineFriendNotification,
  onSelectNotification,
}: NavbarProps) {
  const isSignedIn = Boolean(user);
  const isVipFounder = profile?.is_owner === true;

  const activeMobileTab =
    route.kind === 'home'
      ? 'home'
      : route.kind === 'tradez'
        ? 'feed'
        : route.kind === 'trades'
          ? 'trades'
          : route.kind === 'crews'
            ? 'crews'
            : route.kind === 'profile' || route.kind === 'public-profile'
              ? 'profile'
              : 'other';

  return (
    <>
      {/* Compact Top Header */}
      <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between border-b border-zinc-200/80 bg-white/90 px-3 backdrop-blur-xl sm:px-6 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)]/85">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenMobileDrawer}
            aria-label="Open navigation menu"
            className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-zinc-200/80 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 md:hidden dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)] dark:text-zinc-200"
          >
            <Menu className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onToggleDesktopPanel}
            aria-label={desktopPanelOpen ? 'Collapse sidebar' : 'Expand sidebar'}
            title={desktopPanelOpen ? 'Collapse sidebar' : 'Expand sidebar'}
            className="hidden min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-zinc-200/80 bg-zinc-50 text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 md:flex dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)] dark:text-zinc-300 dark:hover:text-white"
          >
            <PanelLeft className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate({kind: 'home'})}
            className="flex items-center text-zinc-900 dark:text-white"
          >
            <AftlozLogo size="sm" showWordmark />
          </button>
        </div>

        <div className="flex items-center gap-2">
          {isVipFounder ? (
            <button
              type="button"
              onClick={() => onNavigate({kind: 'owner'})}
              title="Owner Hub"
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-2.5 text-xs font-extrabold transition-colors ${
                route.kind === 'owner'
                  ? 'border-[#FFB800]/75 bg-[#FFB800]/20 text-amber-800 dark:text-[#FFB800]'
                  : 'border-[#FFB800]/40 bg-[#FFB800]/10 text-amber-700 hover:bg-[#FFB800]/20 dark:text-amber-300'
              }`}
            >
              <Crown className="h-3.5 w-3.5 text-[#FFB800]" aria-hidden="true" />
              <span className="hidden sm:inline">Owner</span>
              {ownerPendingCount > 0 ? (
                <span className="rounded-full bg-[#FFB800] px-1.5 py-0.5 font-mono text-[10px] font-extrabold tabular-nums text-[#05080d]">
                  {ownerPendingCount > 99 ? '99+' : ownerPendingCount}
                </span>
              ) : null}
            </button>
          ) : null}

          <NotificationBell
            isSignedIn={isSignedIn}
            notifications={notifications}
            unreadCount={unreadNotificationsCount}
            onMarkRead={onMarkNotificationRead}
            onMarkManyRead={onMarkManyNotificationsRead}
            onMarkAllRead={onMarkAllNotificationsRead}
            onDeleteAll={onDeleteAllNotifications}
            onAcceptFriendRequest={onAcceptFriendNotification}
            onDeclineFriendRequest={onDeclineFriendNotification}
            onSelectNotification={onSelectNotification}
            onViewAll={() => onNavigate({kind: 'notifications'})}
            onRequireSignIn={() =>
              onOpenSignIn('Sign in with Discord or Google to view notifications.')
            }
          />

          <button
            type="button"
            onClick={() => {
              if (!isSignedIn) {
                onOpenSignIn('Sign in with Discord or Google to send direct messages.');
                return;
              }
              onOpenDMs();
            }}
            aria-label={`Direct Messages${unreadDmsCount > 0 ? ` (${unreadDmsCount} unread)` : ''}`}
            className={`relative flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border transition-colors ${
              route.kind === 'messages'
                ? 'aftloz-accent-soft'
                : 'border-zinc-200/80 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)] dark:text-zinc-200'
            }`}
          >
            <MessageCircle className="h-4 w-4" aria-hidden="true" />
            {unreadDmsCount > 0 ? (
              <span className="aftloz-accent-bg absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 font-mono text-[10px] font-extrabold tabular-nums shadow">
                {unreadDmsCount > 99 ? '99+' : unreadDmsCount}
              </span>
            ) : null}
          </button>

          {/* Members Toggle Button (opens Right Drawer) */}
          <button
            type="button"
            onClick={onToggleMembers}
            aria-label={membersOpen ? 'Hide members list' : 'Show members list'}
            title="Community Members"
            className={`flex min-h-[38px] items-center gap-1.5 rounded-xl border px-2.5 text-xs font-bold transition-colors ${
              membersOpen
                ? 'aftloz-accent-soft'
                : 'border-zinc-200/80 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)] dark:text-zinc-200'
            }`}
          >
            <Users className="h-4 w-4" aria-hidden="true" />
            {onlineCount > 0 ? (
              <span className="font-mono text-[11px] tabular-nums">{onlineCount}</span>
            ) : null}
          </button>

          <button
            type="button"
            onClick={onOpenSiteFeedback}
            title="Suggest / Report"
            className="hidden min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-zinc-200/80 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 sm:flex dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)] dark:text-zinc-200"
          >
            <MessageSquarePlus className="aftloz-accent-text h-4 w-4" />
          </button>

          {isSignedIn ? (
            <button
              type="button"
              onClick={onOpenDrop}
              className="aftloz-accent-bg flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl px-3.5 text-xs font-extrabold shadow-md transition-all hover:brightness-110 active:scale-[0.98]"
            >
              <span>+ Drop Demo</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onOpenSignIn()}
              className="aftloz-accent-bg flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl px-3.5 text-xs font-extrabold shadow-md transition-all hover:brightness-110 active:scale-[0.98]"
            >
              <LogIn className="h-4 w-4" aria-hidden="true" />
              <span>Sign In</span>
            </button>
          )}

          {isSignedIn && profile ? (
            <button
              type="button"
              onClick={onOpenProfile}
              aria-label="Open profile"
              className="ml-1 flex items-center rounded-full ring-2 ring-transparent transition-all hover:ring-amber-500/50"
            >
              <UserAvatar
                username={profile.username}
                avatarUrl={profile.avatar_url}
                size="sm"
                isOwner={isVipFounder}
              />
            </button>
          ) : null}
        </div>
      </header>

      {/* Mobile Bottom Navigation Bar (< md) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-zinc-200/80 bg-white/95 backdrop-blur-xl md:hidden dark:border-white/[0.08] dark:bg-[var(--aftloz-rail)]/95"
      >
        <div className="grid h-16 grid-cols-5 items-center px-1">
          <button
            type="button"
            onClick={() => onNavigate({kind: 'home'})}
            className={`flex h-full flex-col items-center justify-center gap-1 text-[10px] font-bold transition-colors ${
              activeMobileTab === 'home'
                ? 'aftloz-accent-text'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            <Home className="h-5 w-5" aria-hidden="true" />
            <span>Home</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate({kind: 'tradez', mediaTab: 'all'})}
            className={`flex h-full flex-col items-center justify-center gap-1 text-[10px] font-bold transition-colors ${
              activeMobileTab === 'feed'
                ? 'aftloz-accent-text'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            <Music2 className="h-5 w-5" aria-hidden="true" />
            <span>Feed</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate({kind: 'trades', initialSubTab: 'duels'})}
            className={`flex h-full flex-col items-center justify-center gap-1 text-[10px] font-bold transition-colors ${
              activeMobileTab === 'trades'
                ? 'aftloz-accent-text'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            <ArrowLeftRight className="h-5 w-5" aria-hidden="true" />
            <span>Duels</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate({kind: 'crews'})}
            className={`flex h-full flex-col items-center justify-center gap-1 text-[10px] font-bold transition-colors ${
              activeMobileTab === 'crews'
                ? 'text-amber-500'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            <Users className="h-5 w-5" aria-hidden="true" />
            <span>Crews</span>
          </button>

          <button
            type="button"
            onClick={onOpenProfile}
            className={`flex h-full flex-col items-center justify-center gap-1 text-[10px] font-bold transition-colors ${
              activeMobileTab === 'profile'
                ? 'aftloz-accent-text'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            <UserAvatar
              username={profile?.username}
              avatarUrl={profile?.avatar_url}
              size="xs"
              isOwner={isVipFounder}
            />
            <span>Profile</span>
          </button>
        </div>
      </nav>
    </>
  );
}
