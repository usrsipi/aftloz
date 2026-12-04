import type {User} from '@supabase/supabase-js';
import {
  ArrowLeftRight,
  Crown,
  Home,
  LogIn,
  Menu,
  MessageCircle,
  Music2,
  PanelLeft,
  Plus,
  Users,
} from 'lucide-react';
import {motion} from 'motion/react';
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
  onMarkNotificationRead,
  onMarkManyNotificationsRead,
  onMarkAllNotificationsRead,
  onDeleteAllNotifications,
  onAcceptFriendNotification,
  onDeclineFriendNotification,
  onSelectNotification,
}: NavbarProps) {
  const isSignedIn = Boolean(user);
  const isOwnerUser = profile?.is_owner === true;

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

  const mobileTabs = [
    {id: 'home' as const, label: 'Home', icon: Home, onClick: () => onNavigate({kind: 'home'})},
    {
      id: 'feed' as const,
      label: 'Feed',
      icon: Music2,
      onClick: () => onNavigate({kind: 'tradez', mediaTab: 'all'}),
    },
    {
      id: 'trades' as const,
      label: 'Trades',
      icon: ArrowLeftRight,
      onClick: () => onNavigate({kind: 'trades', initialSubTab: 'trades'}),
    },
    {id: 'crews' as const, label: 'Crews', icon: Users, onClick: () => onNavigate({kind: 'crews'})},
  ];

  return (
    <>
      {/* Sleek Frosted Top Bar */}
      <header className="aftloz-glass sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between border-b border-zinc-200/80 bg-white/85 px-3 sm:px-5 dark:border-white/[0.06] dark:bg-[var(--aftloz-rail)]/80">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenMobileDrawer}
            aria-label="Open navigation menu"
            className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl text-zinc-700 transition-colors hover:bg-zinc-100 md:hidden dark:text-zinc-200 dark:hover:bg-white/[0.06]"
          >
            <Menu className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onToggleDesktopPanel}
            aria-label={desktopPanelOpen ? 'Collapse sidebar' : 'Expand sidebar'}
            title={desktopPanelOpen ? 'Collapse sidebar' : 'Expand sidebar'}
            className="hidden min-h-[36px] min-w-[36px] items-center justify-center rounded-xl text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 md:flex dark:text-zinc-400 dark:hover:bg-white/[0.06] dark:hover:text-white"
          >
            <PanelLeft className="h-4 w-4" />
          </button>

          <motion.button
            type="button"
            whileTap={{scale: 0.97}}
            onClick={() => onNavigate({kind: 'home'})}
            className="flex items-center text-zinc-900 transition-opacity hover:opacity-90 dark:text-white"
          >
            <AftlozLogo size="sm" showWordmark />
          </motion.button>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          {isOwnerUser ? (
            <motion.button
              type="button"
              whileTap={{scale: 0.96}}
              onClick={() => onNavigate({kind: 'owner'})}
              title="Owner Hub"
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border px-2.5 text-xs font-extrabold transition-all ${
                route.kind === 'owner'
                  ? 'border-[#FFB800]/75 bg-[#FFB800]/20 text-amber-800 shadow-[0_0_18px_-6px_rgba(245,158,11,0.65)] dark:text-[#FFB800]'
                  : 'border-[#FFB800]/35 bg-[#FFB800]/10 text-amber-700 hover:border-[#FFB800]/60 hover:bg-[#FFB800]/18 dark:text-amber-300'
              }`}
            >
              <Crown className="h-3.5 w-3.5 text-[#FFB800]" aria-hidden="true" />
              <span className="hidden sm:inline aftloz-owner-rainbow">Owner</span>
              {ownerPendingCount > 0 ? (
                <span className="rounded-full bg-[#FFB800] px-1.5 py-0.5 font-mono text-[10px] font-extrabold tabular-nums text-[#05080d]">
                  {ownerPendingCount > 99 ? '99+' : ownerPendingCount}
                </span>
              ) : null}
            </motion.button>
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

          <motion.button
            type="button"
            whileTap={{scale: 0.95}}
            onClick={() => {
              if (!isSignedIn) {
                onOpenSignIn('Sign in with Discord or Google to send direct messages.');
                return;
              }
              onOpenDMs();
            }}
            aria-label={`Direct Messages${unreadDmsCount > 0 ? ` (${unreadDmsCount} unread)` : ''}`}
            className={`relative flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl border transition-all ${
              route.kind === 'messages'
                ? 'aftloz-accent-soft shadow-[0_0_14px_-4px_var(--aftloz-glow)]'
                : 'border-zinc-200/80 bg-white/70 text-zinc-700 hover:border-zinc-300 hover:bg-zinc-100 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)] dark:text-zinc-200 dark:hover:border-white/[0.16]'
            }`}
          >
            <MessageCircle className="h-4 w-4" aria-hidden="true" />
            {unreadDmsCount > 0 ? (
              <span className="aftloz-accent-bg absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 font-mono text-[10px] font-extrabold tabular-nums shadow">
                {unreadDmsCount > 99 ? '99+' : unreadDmsCount}
              </span>
            ) : null}
          </motion.button>

          {/* Members / Lobby Toggle Button */}
          <motion.button
            type="button"
            whileTap={{scale: 0.95}}
            onClick={onToggleMembers}
            aria-label={membersOpen ? 'Hide members & lobby' : 'Show members & lobby'}
            title="Members & Lobby"
            className={`flex min-h-[36px] items-center gap-1.5 rounded-xl border px-2.5 text-xs font-bold transition-all ${
              membersOpen
                ? 'aftloz-accent-soft shadow-[0_0_14px_-4px_var(--aftloz-glow)]'
                : 'border-transparent text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-white/[0.06] dark:hover:text-white'
            }`}
          >
            <Users className="h-4 w-4" aria-hidden="true" />
            {onlineCount > 0 ? (
              <span className="font-mono text-[11px] tabular-nums">{onlineCount}</span>
            ) : null}
          </motion.button>

          {isSignedIn ? (
            <motion.button
              type="button"
              whileHover={{y: -1}}
              whileTap={{scale: 0.96}}
              onClick={onOpenDrop}
              className="aftloz-accent-bg flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl px-3.5 text-xs font-extrabold shadow-[0_6px_18px_-6px_var(--aftloz-glow)] transition-all hover:brightness-110"
            >
              <Plus className="h-3.5 w-3.5 stroke-[2.75]" aria-hidden="true" />
              <span>Drop Demo</span>
            </motion.button>
          ) : (
            <motion.button
              type="button"
              whileHover={{y: -1}}
              whileTap={{scale: 0.96}}
              onClick={() => onOpenSignIn()}
              className="aftloz-accent-bg flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl px-3.5 text-xs font-extrabold shadow-[0_6px_18px_-6px_var(--aftloz-glow)] transition-all hover:brightness-110"
            >
              <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sign In</span>
            </motion.button>
          )}

          {isSignedIn && profile ? (
            <button
              type="button"
              onClick={onOpenProfile}
              aria-label="Open profile"
              className="ml-0.5 flex items-center rounded-full ring-2 ring-transparent transition-all hover:ring-[var(--aftloz-accent)]/60"
            >
              <UserAvatar
                username={profile.username}
                avatarUrl={profile.avatar_url}
                size="sm"
                isOwner={isOwnerUser}
              />
            </button>
          ) : null}
        </div>
      </header>

      {/* Mobile Bottom Navigation Bar (< md) */}
      <nav
        aria-label="Mobile navigation"
        className="aftloz-glass fixed inset-x-0 bottom-0 z-40 border-t border-zinc-200/80 bg-white/90 md:hidden dark:border-white/[0.08] dark:bg-[var(--aftloz-rail)]/90"
      >
        <div className="grid h-16 grid-cols-5 items-center px-1">
          {mobileTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeMobileTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={tab.onClick}
                className={`relative flex h-full flex-col items-center justify-center gap-1 text-[10px] font-bold transition-colors ${
                  active
                    ? 'aftloz-accent-text'
                    : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                {active ? (
                  <motion.span
                    layoutId="mobile-nav-indicator"
                    transition={{type: 'spring', stiffness: 450, damping: 32}}
                    className="absolute top-0 h-[2px] w-7 rounded-full bg-[var(--aftloz-accent)] shadow-[0_0_8px_var(--aftloz-glow)]"
                  />
                ) : null}
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={onOpenProfile}
            className={`relative flex h-full flex-col items-center justify-center gap-1 text-[10px] font-bold transition-colors ${
              activeMobileTab === 'profile'
                ? 'aftloz-accent-text'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            {activeMobileTab === 'profile' ? (
              <motion.span
                layoutId="mobile-nav-indicator"
                transition={{type: 'spring', stiffness: 450, damping: 32}}
                className="absolute top-0 h-[2px] w-7 rounded-full bg-[var(--aftloz-accent)] shadow-[0_0_8px_var(--aftloz-glow)]"
              />
            ) : null}
            <UserAvatar
              username={profile?.username}
              avatarUrl={profile?.avatar_url}
              size="xs"
              isOwner={isOwnerUser}
            />
            <span>Profile</span>
          </button>
        </div>
      </nav>
    </>
  );
}
