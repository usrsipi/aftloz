import type {User} from '@supabase/supabase-js';
import {
  ArrowLeftRight,
  Crown,
  FileAudio,
  Film,
  Home,
  LogIn,
  LogOut,
  MessageCircle,
  MessageSquarePlus,
  Settings,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import {getDisplayName, getHandleTag} from '../../lib/profileDisplay';
import type {AppRoute} from '../../lib/routing';
import type {AuthProviderType, MediaType, NotificationRecord, Profile} from '../../types/database';
import {AftlozLogo} from './AftlozLogo';
import {NotificationBell} from '../notifications/NotificationBell';
import {ProviderBadge} from './ProviderBadge';
import {UserAvatar} from './UserAvatar';

interface NavbarProps {
  user: User | null;
  profile: Profile | null;
  provider: AuthProviderType | null;
  route: AppRoute;
  activeMediaTab: MediaType;
  onlineCount: number;
  notifications: NotificationRecord[];
  unreadNotificationsCount: number;
  unreadDmsCount: number;
  incomingTradesCount?: number;
  ownerPendingCount: number;
  membersOpen: boolean;
  onToggleMembers: () => void;
  onSelectMediaTab: (tab: MediaType) => void;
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
  provider,
  route,
  activeMediaTab,
  onlineCount,
  notifications,
  unreadNotificationsCount,
  unreadDmsCount,
  incomingTradesCount = 0,
  ownerPendingCount,
  membersOpen,
  onToggleMembers,
  onSelectMediaTab,
  onNavigate,
  onOpenDrop,
  onOpenProfile,
  onOpenDMs,
  onOpenSignIn,
  onOpenSiteFeedback,
  onSignOut,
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
  const displayName = profile ? getDisplayName(profile, '@member') : '@member';

  const activeTab =
    route.kind === 'home'
      ? 'home'
      : route.kind === 'tradez'
        ? activeMediaTab
        : route.kind === 'trades'
          ? 'trades'
          : route.kind === 'crews'
            ? 'crews'
            : route.kind === 'credits'
              ? 'credits'
              : route.kind === 'owner'
                ? 'owner'
                : route.kind === 'profile' || route.kind === 'public-profile'
                  ? 'profile'
                  : 'other';

  return (
    <>
      {/* Modern Floating Top-Bar Architecture */}
      <header className="sticky top-0 z-40 border-b border-zinc-200/80 bg-white/90 backdrop-blur-xl dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)]/85">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
          {/* Left: Logo & Horizontal Pill Navigation */}
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => onNavigate({kind: 'home'})}
              className="flex items-center gap-2 text-zinc-900 transition-opacity hover:opacity-85 dark:text-white"
            >
              <AftlozLogo size="sm" showWordmark />
            </button>

            {/* Desktop Horizontal Pill Links */}
            <nav aria-label="Main navigation" className="hidden items-center gap-1.5 md:flex">
              <button
                type="button"
                onClick={() => onNavigate({kind: 'home'})}
                className={`flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 text-xs font-bold transition-all ${
                  activeTab === 'home'
                    ? 'aftloz-accent-soft border'
                    : 'text-zinc-600 hover:bg-zinc-200/60 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-white/[0.06] dark:hover:text-white'
                }`}
              >
                <Home className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Home</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onNavigate({kind: 'tradez', mediaTab: 'audio'});
                  onSelectMediaTab('audio');
                }}
                className={`flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 text-xs font-bold transition-all ${
                  activeTab === 'audio'
                    ? 'aftloz-accent-soft border'
                    : 'text-zinc-600 hover:bg-zinc-200/60 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-white/[0.06] dark:hover:text-white'
                }`}
              >
                <FileAudio className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Audio</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onNavigate({kind: 'tradez', mediaTab: 'video'});
                  onSelectMediaTab('video');
                }}
                className={`flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 text-xs font-bold transition-all ${
                  activeTab === 'video'
                    ? 'aftloz-accent-soft border'
                    : 'text-zinc-600 hover:bg-zinc-200/60 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-white/[0.06] dark:hover:text-white'
                }`}
              >
                <Film className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Videos</span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate({kind: 'trades'})}
                className={`flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 text-xs font-bold transition-all ${
                  activeTab === 'trades'
                    ? 'aftloz-accent-soft border'
                    : 'text-zinc-600 hover:bg-zinc-200/60 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-white/[0.06] dark:hover:text-white'
                }`}
              >
                <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Trades</span>
                {incomingTradesCount > 0 ? (
                  <span className="aftloz-accent-bg rounded-full px-1.5 py-0.2 font-mono text-[9px] font-extrabold tabular-nums">
                    {incomingTradesCount}
                  </span>
                ) : null}
              </button>

              <button
                type="button"
                onClick={() => onNavigate({kind: 'crews'})}
                className={`flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 text-xs font-bold transition-all ${
                  activeTab === 'crews'
                    ? 'bg-[#FFB800]/16 text-amber-700 dark:text-[#FFB800]'
                    : 'text-zinc-600 hover:bg-zinc-200/60 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-white/[0.06] dark:hover:text-white'
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
                <span>Crews</span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate({kind: 'credits'})}
                className={`flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 text-xs font-bold transition-all ${
                  activeTab === 'credits'
                    ? 'bg-[#FFB800]/16 text-amber-700 dark:text-[#FFB800]'
                    : 'text-zinc-600 hover:bg-zinc-200/60 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-white/[0.06] dark:hover:text-white'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                <span>Credits</span>
              </button>

              {/* Gleaming Gold Owner Tab (visible ONLY when is_owner === true) */}
              {isVipFounder ? (
                <button
                  type="button"
                  onClick={() => onNavigate({kind: 'owner'})}
                  className={`flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 text-xs font-extrabold transition-all ${
                    activeTab === 'owner'
                      ? 'border-amber-500/70 bg-amber-500/22 text-amber-900 shadow-[0_0_12px_rgba(245,158,11,0.35)] dark:text-amber-300'
                      : 'border-amber-500/40 bg-amber-500/10 text-amber-800 hover:bg-amber-500/18 dark:text-amber-400'
                  }`}
                >
                  <Crown className="h-3.5 w-3.5 shrink-0 text-amber-400" aria-hidden="true" />
                  <span>Owner</span>
                  {ownerPendingCount > 0 ? (
                    <span className="rounded-full bg-[#FFB800] px-1.5 py-0.2 font-mono text-[9px] font-extrabold text-[#0A090B]">
                      {ownerPendingCount}
                    </span>
                  ) : null}
                </button>
              ) : null}
            </nav>
          </div>

          {/* Right Action Utilities & Profile */}
          <div className="flex items-center gap-2">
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
                  ? 'aftloz-accent-soft'
                  : 'border-zinc-200/80 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)] dark:text-zinc-200 dark:hover:bg-white/[0.06]'
              }`}
            >
              <MessageCircle className="h-4 w-4" aria-hidden="true" />
              {unreadDmsCount > 0 ? (
                <span className="aftloz-accent-bg absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 font-mono text-[10px] font-extrabold tabular-nums shadow">
                  {unreadDmsCount > 99 ? '99+' : unreadDmsCount}
                </span>
              ) : null}
            </button>

            {/* Members Toggle Button (Slides over right drawer) */}
            <button
              type="button"
              onClick={onToggleMembers}
              aria-label={membersOpen ? 'Hide members drawer' : 'Show members drawer'}
              title="Community Members"
              className={`flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-colors ${
                membersOpen
                  ? 'aftloz-accent-soft'
                  : 'border-zinc-200/80 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)] dark:text-zinc-200 dark:hover:bg-white/[0.06]'
              }`}
            >
              <Users className="h-4 w-4" aria-hidden="true" />
              <span className="font-mono text-[11px] tabular-nums">{onlineCount}</span>
            </button>

            {/* Suggest Site Change */}
            <button
              type="button"
              onClick={onOpenSiteFeedback}
              title="Suggest or Request Site Change"
              aria-label="Suggest or Request Site Change"
              className="hidden min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-zinc-200/80 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 sm:flex dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)] dark:text-zinc-200 dark:hover:bg-white/[0.06]"
            >
              <MessageSquarePlus className="aftloz-accent-text h-4 w-4" />
            </button>

            {/* Drop Demo CTA or Sign In */}
            {isSignedIn ? (
              <button
                type="button"
                onClick={onOpenDrop}
                className="aftloz-accent-bg flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl px-3.5 text-xs font-extrabold shadow-md transition-all hover:brightness-110 active:scale-[0.98] sm:px-4 sm:text-sm"
              >
                <span>+ Drop Demo</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onOpenSignIn()}
                className="aftloz-accent-bg flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl px-4 text-xs font-extrabold shadow-md transition-all hover:brightness-110 active:scale-[0.98]"
              >
                <LogIn className="h-4 w-4" aria-hidden="true" />
                <span>Sign In</span>
              </button>
            )}

            {/* User Avatar Profile Button when signed in */}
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
        </div>
      </header>

      {/* Mobile Floating Bottom App Dock (< md) */}
      <nav
        aria-label="Mobile application navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-zinc-200/80 bg-white/95 backdrop-blur-xl md:hidden dark:border-white/[0.08] dark:bg-[var(--aftloz-rail)]/95"
      >
        <div className="grid h-16 grid-cols-5 items-center px-2">
          <button
            type="button"
            onClick={() => onNavigate({kind: 'home'})}
            className={`flex h-full flex-col items-center justify-center gap-1 text-[10px] font-bold transition-colors ${
              activeTab === 'home'
                ? 'aftloz-accent-text'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            <Home className="h-5 w-5" aria-hidden="true" />
            <span>Home</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onNavigate({kind: 'tradez', mediaTab: 'audio'});
              onSelectMediaTab('audio');
            }}
            className={`flex h-full flex-col items-center justify-center gap-1 text-[10px] font-bold transition-colors ${
              activeTab === 'audio' || activeTab === 'video'
                ? 'aftloz-accent-text'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            <FileAudio className="h-5 w-5" aria-hidden="true" />
            <span>Demos</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate({kind: 'trades'})}
            className={`flex h-full flex-col items-center justify-center gap-1 text-[10px] font-bold transition-colors ${
              activeTab === 'trades'
                ? 'aftloz-accent-text'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            <ArrowLeftRight className="h-5 w-5" aria-hidden="true" />
            <span>Trades</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate({kind: 'crews'})}
            className={`flex h-full flex-col items-center justify-center gap-1 text-[10px] font-bold transition-colors ${
              activeTab === 'crews'
                ? 'text-amber-500'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            <span>Crews</span>
          </button>

          <button
            type="button"
            onClick={onToggleMembers}
            className={`flex h-full flex-col items-center justify-center gap-1 text-[10px] font-bold transition-colors ${
              membersOpen ? 'aftloz-accent-text' : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            <Users className="h-5 w-5" aria-hidden="true" />
            <span>Members</span>
          </button>
        </div>
      </nav>
    </>
  );
}
