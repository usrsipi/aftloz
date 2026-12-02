import {
  FileAudio,
  Film,
  Home,
  LogIn,
  Menu,
  MessageCircle,
  PanelLeft,
  Plus,
  ShieldCheck,
  User as UserIcon,
  Users,
} from 'lucide-react';
import type {AppRoute} from '../../lib/routing';
import type {MediaType, NotificationRecord} from '../../types/database';
import {NotificationBell} from '../notifications/NotificationBell';
import {AftlozLogo} from './AftlozLogo';

interface NavbarProps {
  isSignedIn: boolean;
  route: AppRoute;
  activeMediaTab: MediaType;
  desktopPanelOpen: boolean;
  membersDesktopOpen: boolean;
  onlineCount: number;
  notifications: NotificationRecord[];
  unreadNotificationsCount: number;
  unreadDmsCount: number;
  onToggleDesktopPanel: () => void;
  onToggleMembersDesktop: () => void;
  onOpenMobileDrawer: () => void;
  onOpenMembersMobile: () => void;
  onSelectMediaTab: (tab: MediaType) => void;
  onNavigate: (route: AppRoute) => void;
  onOpenDrop: () => void;
  onOpenProfile: () => void;
  onOpenDMs: () => void;
  onOpenSignIn: (reason?: string) => void;
  onMarkNotificationRead: (id: string) => Promise<void>;
  onMarkManyNotificationsRead: (ids: string[]) => Promise<void>;
  onMarkAllNotificationsRead: () => Promise<void>;
  onDeleteAllNotifications: () => Promise<void>;
  onAcceptFriendNotification: (n: NotificationRecord) => Promise<void>;
  onDeclineFriendNotification: (n: NotificationRecord) => Promise<void>;
  onSelectNotification: (n: NotificationRecord) => void;
}

export function Navbar({
  isSignedIn,
  route,
  activeMediaTab,
  desktopPanelOpen,
  membersDesktopOpen,
  onlineCount,
  notifications,
  unreadNotificationsCount,
  unreadDmsCount,
  onToggleDesktopPanel,
  onToggleMembersDesktop,
  onOpenMobileDrawer,
  onOpenMembersMobile,
  onSelectMediaTab,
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
  const pageTitle =
    route.kind === 'home'
      ? 'Home'
      : route.kind === 'public-profile'
        ? `@${route.username}`
        : route.kind === 'profile'
          ? 'Profile'
          : route.kind === 'trades'
            ? 'Trades'
            : route.kind === 'crews'
              ? 'Community Crew'
              : route.kind === 'notifications'
                ? 'Notifications'
                : route.kind === 'messages'
                  ? 'Direct Messages'
                  : route.kind === 'owner'
                    ? 'Owner Hub'
                    : route.kind === 'settings'
                      ? 'Settings'
                      : route.kind === 'credits'
                        ? 'Credits'
                        : activeMediaTab === 'video'
                          ? 'Video Demos'
                          : 'Audio Demos';

  const activeMobileTab =
    route.kind === 'home'
      ? 'home'
      : route.kind === 'profile' || route.kind === 'public-profile'
        ? 'profile'
        : route.kind === 'crews'
          ? 'crews'
          : route.kind === 'tradez'
            ? activeMediaTab
            : 'other';

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-zinc-200 bg-white/90 backdrop-blur-md dark:border-[#1f2432] dark:bg-[var(--aftloz-bg)]/90">
        <div className="flex h-14 items-center justify-between gap-2 px-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={onOpenMobileDrawer}
              aria-label="Open navigation menu"
              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 md:hidden dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)] dark:text-zinc-200"
            >
              <Menu className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={onToggleDesktopPanel}
              aria-label={desktopPanelOpen ? 'Collapse navigation' : 'Expand navigation'}
              title={desktopPanelOpen ? 'Collapse navigation' : 'Expand navigation'}
              className="hidden min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 md:flex dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)] dark:text-zinc-300 dark:hover:text-white"
            >
              <PanelLeft className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => onNavigate({kind: 'home'})}
              className="flex items-center text-zinc-900 md:hidden dark:text-white"
            >
              <AftlozLogo size="sm" showWordmark />
            </button>

            <div className="hidden min-w-0 items-center gap-2 md:flex">
              <span className="truncate font-display text-sm font-extrabold tracking-tight text-zinc-900 dark:text-white">
                {pageTitle}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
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
              className={`relative flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border transition-colors ${
                route.kind === 'messages'
                  ? 'border-[#00F0FF]/55 bg-[#00F0FF]/12 text-[#00F0FF]'
                  : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 hover:text-zinc-900 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)] dark:text-zinc-200 dark:hover:bg-zinc-800'
              }`}
            >
              <MessageCircle className="h-4 w-4" aria-hidden="true" />
              {unreadDmsCount > 0 ? (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#00F0FF] px-1 font-mono text-[10px] font-extrabold tabular-nums text-[#05080d] shadow">
                  {unreadDmsCount > 99 ? '99+' : unreadDmsCount}
                </span>
              ) : null}
            </button>

            <button
              type="button"
              onClick={onToggleMembersDesktop}
              aria-label={membersDesktopOpen ? 'Hide members list' : 'Show members list'}
              title={membersDesktopOpen ? 'Hide members list' : 'Show members list'}
              className={`hidden min-h-[40px] items-center gap-1.5 rounded-xl border px-2.5 text-xs font-bold transition-colors lg:flex ${
                membersDesktopOpen
                  ? 'border-[#00F0FF]/45 bg-[#00F0FF]/10 text-cyan-700 dark:text-[#00F0FF]'
                  : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)] dark:text-zinc-200 dark:hover:bg-zinc-800'
              }`}
            >
              <Users className="h-4 w-4" aria-hidden="true" />
              <span className="font-mono text-[11px] tabular-nums">{onlineCount}</span>
            </button>

            <button
              type="button"
              onClick={onOpenMembersMobile}
              aria-label="Open members list"
              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 lg:hidden dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)] dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <Users className="h-4 w-4" aria-hidden="true" />
            </button>

            {isSignedIn ? (
              <button
                type="button"
                onClick={onOpenDrop}
                className="flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-[#00F0FF] px-3 text-xs font-extrabold text-[#05080d] shadow-md shadow-[#00F0FF]/20 transition-all hover:brightness-110 active:scale-[0.98] whitespace-nowrap sm:px-4 sm:text-sm"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">Drop a Demo</span>
                <span className="sm:hidden">Drop</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onOpenSignIn()}
                className="flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-[#00F0FF] px-3.5 text-xs font-extrabold text-[#05080d] shadow-md shadow-[#00F0FF]/20 transition-all hover:brightness-110 active:scale-[0.98] whitespace-nowrap sm:px-4 sm:text-sm"
              >
                <LogIn className="h-4 w-4" aria-hidden="true" />
                <span>Sign In</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Mobile 5-Tab Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-zinc-200 bg-white/95 backdrop-blur-md md:hidden dark:border-[#1f2432] dark:bg-[var(--aftloz-rail)]/95"
      >
        <div className="grid h-16 grid-cols-5 items-center">
          <button
            type="button"
            onClick={() => onNavigate({kind: 'home'})}
            className={`flex h-full min-h-[44px] flex-col items-center justify-center gap-1 text-[10px] font-semibold transition-colors ${
              activeMobileTab === 'home'
                ? 'text-cyan-600 dark:text-[#00F0FF]'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            <Home className="h-5 w-5" aria-hidden="true" />
            <span>Home</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectMediaTab('audio')}
            className={`flex h-full min-h-[44px] flex-col items-center justify-center gap-1 text-[10px] font-semibold transition-colors ${
              activeMobileTab === 'audio'
                ? 'text-cyan-600 dark:text-[#00F0FF]'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            <FileAudio className="h-5 w-5" aria-hidden="true" />
            <span>Audio</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectMediaTab('video')}
            className={`flex h-full min-h-[44px] flex-col items-center justify-center gap-1 text-[10px] font-semibold transition-colors ${
              activeMobileTab === 'video'
                ? 'text-cyan-600 dark:text-[#00F0FF]'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            <Film className="h-5 w-5" aria-hidden="true" />
            <span>Videos</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate({kind: 'crews'})}
            className={`flex h-full min-h-[44px] flex-col items-center justify-center gap-1 text-[10px] font-semibold transition-colors ${
              activeMobileTab === 'crews'
                ? 'text-amber-600 dark:text-[#FFB800]'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            <span>Crew</span>
          </button>

          <button
            type="button"
            onClick={onOpenProfile}
            className={`flex h-full min-h-[44px] flex-col items-center justify-center gap-1 text-[10px] font-semibold transition-colors ${
              activeMobileTab === 'profile'
                ? 'text-cyan-600 dark:text-[#00F0FF]'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            <UserIcon className="h-5 w-5" aria-hidden="true" />
            <span>Profile</span>
          </button>
        </div>
      </nav>
    </>
  );
}
