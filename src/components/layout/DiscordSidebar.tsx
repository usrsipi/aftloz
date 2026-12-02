import type {User} from '@supabase/supabase-js';
import {
  ArrowLeftRight,
  Bell,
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
  X,
} from 'lucide-react';
import {getDisplayName, getHandleTag} from '../../lib/profileDisplay';
import type {AppRoute} from '../../lib/routing';
import type {AuthProviderType, MediaType, Profile} from '../../types/database';
import {AftlozLogo} from './AftlozLogo';
import {ProviderBadge} from './ProviderBadge';
import {UserAvatar} from './UserAvatar';

export type SidebarChannel =
  | 'home'
  | 'audio'
  | 'video'
  | 'trades'
  | 'crews'
  | 'notifications'
  | 'messages'
  | 'owner'
  | 'profile'
  | 'settings'
  | 'credits';

interface DiscordSidebarProps {
  user: User | null;
  profile: Profile | null;
  provider: AuthProviderType | null;
  route: AppRoute;
  activeMediaTab: MediaType;
  audioCount: number;
  videoCount: number;
  unreadNotificationsCount: number;
  unreadDmsCount: number;
  incomingTradesCount?: number;
  ownerPendingCount: number;
  desktopPanelOpen: boolean;
  mobileDrawerOpen: boolean;
  onCloseMobileDrawer: () => void;
  onSelectChannel: (channel: SidebarChannel) => void;
  onOpenSignIn: (reason?: string) => void;
  onOpenSiteFeedback: () => void;
  onSignOut: () => Promise<void>;
}

export function DiscordSidebar({
  user,
  profile,
  provider,
  route,
  activeMediaTab,
  audioCount,
  videoCount,
  unreadNotificationsCount,
  unreadDmsCount,
  incomingTradesCount = 0,
  ownerPendingCount,
  desktopPanelOpen,
  mobileDrawerOpen,
  onCloseMobileDrawer,
  onSelectChannel,
  onOpenSignIn,
  onOpenSiteFeedback,
  onSignOut,
}: DiscordSidebarProps) {
  const activeChannel: SidebarChannel | 'public' =
    route.kind === 'home'
      ? 'home'
      : route.kind === 'tradez'
        ? activeMediaTab === 'video'
          ? 'video'
          : 'audio'
        : route.kind === 'trades'
          ? 'trades'
          : route.kind === 'crews'
            ? 'crews'
            : route.kind === 'notifications'
              ? 'notifications'
              : route.kind === 'messages'
                ? 'messages'
                : route.kind === 'owner'
                  ? 'owner'
                  : route.kind === 'settings'
                    ? 'settings'
                    : route.kind === 'credits'
                      ? 'credits'
                      : 'public';

  const handleChannelClick = (channel: SidebarChannel) => {
    onSelectChannel(channel);
    onCloseMobileDrawer();
  };

  const isVipFounder = profile?.is_owner === true;
  const displayName = profile ? getDisplayName(profile, '@member') : '@member';
  const handleTag = profile ? getHandleTag(profile) : null;

  const renderChannelPanelContent = (isMobileDrawer: boolean) => (
    <div className="flex h-full flex-col">
      {/* Brand header */}
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-zinc-200 px-4 dark:border-[#1f2432]">
        <button
          type="button"
          onClick={() => handleChannelClick('home')}
          className="flex min-w-0 items-center gap-2 text-left text-zinc-900 dark:text-white"
        >
          <AftlozLogo size="sm" showWordmark />
        </button>

        {isMobileDrawer ? (
          <button
            type="button"
            onClick={onCloseMobileDrawer}
            aria-label="Close navigation drawer"
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}
      </div>

      {/* Navigation */}
      <nav aria-label="Primary navigation" className="flex-1 overflow-y-auto px-3 py-4">
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => handleChannelClick('home')}
            className={`flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-3 text-xs font-semibold transition-colors ${
              activeChannel === 'home'
                ? 'aftloz-accent-soft border text-cyan-800 dark:text-white'
                : 'text-zinc-600 hover:bg-zinc-200/60 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/50 dark:hover:text-zinc-100'
            }`}
          >
            <Home
              className={`h-4 w-4 shrink-0 ${
                activeChannel === 'home'
                  ? 'aftloz-accent-text'
                  : 'text-zinc-400 dark:text-zinc-500'
              }`}
              aria-hidden="true"
            />
            <span>Home</span>
          </button>
        </div>

        {/* Grouped Demos Section */}
        <div className="mt-4">
          <p className="px-3 pb-1.5 font-mono text-[10px] font-extrabold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
            Demos
          </p>
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => handleChannelClick('audio')}
              className={`flex min-h-[40px] w-full items-center justify-between rounded-xl px-3 text-xs font-semibold transition-colors ${
                activeChannel === 'audio'
                  ? 'aftloz-accent-soft border text-cyan-800 dark:text-white'
                  : 'text-zinc-600 hover:bg-zinc-200/60 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/50 dark:hover:text-zinc-100'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <FileAudio
                  className={`h-4 w-4 shrink-0 ${
                    activeChannel === 'audio'
                      ? 'aftloz-accent-text'
                      : 'text-zinc-400 dark:text-zinc-500'
                  }`}
                  aria-hidden="true"
                />
                <span className="truncate">Audio Demos</span>
              </span>
              <span className="font-mono text-[11px] font-bold tabular-nums text-zinc-400 dark:text-zinc-500">
                {audioCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleChannelClick('video')}
              className={`flex min-h-[40px] w-full items-center justify-between rounded-xl px-3 text-xs font-semibold transition-colors ${
                activeChannel === 'video'
                  ? 'aftloz-accent-soft border text-cyan-800 dark:text-white'
                  : 'text-zinc-600 hover:bg-zinc-200/60 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/50 dark:hover:text-zinc-100'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <Film
                  className={`h-4 w-4 shrink-0 ${
                    activeChannel === 'video'
                      ? 'aftloz-accent-text'
                      : 'text-zinc-400 dark:text-zinc-500'
                  }`}
                  aria-hidden="true"
                />
                <span className="truncate">Video Demos</span>
              </span>
              <span className="font-mono text-[11px] font-bold tabular-nums text-zinc-400 dark:text-zinc-500">
                {videoCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleChannelClick('trades')}
              className={`flex min-h-[40px] w-full items-center justify-between rounded-xl px-3 text-xs font-semibold transition-colors ${
                activeChannel === 'trades'
                  ? 'aftloz-accent-soft border text-cyan-800 dark:text-white'
                  : 'text-zinc-600 hover:bg-zinc-200/60 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/50 dark:hover:text-zinc-100'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <ArrowLeftRight
                  className={`h-4 w-4 shrink-0 ${
                    activeChannel === 'trades'
                      ? 'aftloz-accent-text'
                      : 'text-zinc-400 dark:text-zinc-500'
                  }`}
                  aria-hidden="true"
                />
                <span className="truncate">Trades</span>
              </span>
              {incomingTradesCount > 0 ? (
                <span className="aftloz-accent-bg rounded-full px-1.5 py-0.5 font-mono text-[10px] font-extrabold tabular-nums">
                  {incomingTradesCount > 99 ? '99+' : incomingTradesCount}
                </span>
              ) : null}
            </button>
          </div>
        </div>

        <div className="my-3.5 border-t border-zinc-200/80 dark:border-[#1f2432]" />

        <div className="space-y-1">
          <button
            type="button"
            onClick={() => handleChannelClick('crews')}
            className={`flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-3 text-xs font-semibold transition-colors ${
              activeChannel === 'crews'
                ? 'bg-[#FFB800]/14 text-amber-700 dark:text-[#FFB800]'
                : 'text-zinc-600 hover:bg-zinc-200/60 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/50 dark:hover:text-zinc-100'
            }`}
          >
            <ShieldCheck
              className={`h-4 w-4 shrink-0 ${
                activeChannel === 'crews'
                  ? 'text-[#FFB800]'
                  : 'text-zinc-400 dark:text-zinc-500'
              }`}
              aria-hidden="true"
            />
            <span className="truncate">Community Crew</span>
          </button>

          <button
            type="button"
            onClick={() => handleChannelClick('notifications')}
            className={`flex min-h-[40px] w-full items-center justify-between rounded-xl px-3 text-xs font-semibold transition-colors ${
              activeChannel === 'notifications'
                ? 'aftloz-accent-soft border text-cyan-800 dark:text-white'
                : 'text-zinc-600 hover:bg-zinc-200/60 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/50 dark:hover:text-zinc-100'
            }`}
          >
            <span className="flex items-center gap-2.5 truncate">
              <Bell
                className={`h-4 w-4 shrink-0 ${
                  activeChannel === 'notifications'
                    ? 'aftloz-accent-text'
                    : 'text-zinc-400 dark:text-zinc-500'
                }`}
                aria-hidden="true"
              />
              <span className="truncate">Notifications</span>
            </span>
            {unreadNotificationsCount > 0 ? (
              <span className="rounded-full bg-[#FF4D5A] px-1.5 py-0.5 font-mono text-[10px] font-extrabold tabular-nums text-white">
                {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
              </span>
            ) : null}
          </button>

          <button
            type="button"
            onClick={() => handleChannelClick('messages')}
            className={`flex min-h-[40px] w-full items-center justify-between rounded-xl px-3 text-xs font-semibold transition-colors ${
              activeChannel === 'messages'
                ? 'aftloz-accent-soft border text-cyan-800 dark:text-white'
                : 'text-zinc-600 hover:bg-zinc-200/60 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/50 dark:hover:text-zinc-100'
            }`}
          >
            <span className="flex items-center gap-2.5 truncate">
              <MessageCircle
                className={`h-4 w-4 shrink-0 ${
                  activeChannel === 'messages'
                    ? 'aftloz-accent-text'
                    : 'text-zinc-400 dark:text-zinc-500'
                }`}
                aria-hidden="true"
              />
              <span className="truncate">Messages</span>
            </span>
            {unreadDmsCount > 0 ? (
              <span className="aftloz-accent-bg rounded-full px-1.5 py-0.5 font-mono text-[10px] font-extrabold tabular-nums">
                {unreadDmsCount > 99 ? '99+' : unreadDmsCount}
              </span>
            ) : null}
          </button>

          <button
            type="button"
            onClick={() => handleChannelClick('credits')}
            className={`flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-3 text-xs font-semibold transition-colors ${
              activeChannel === 'credits'
                ? 'bg-[#FFB800]/14 text-amber-700 dark:text-[#FFB800]'
                : 'text-zinc-600 hover:bg-zinc-200/60 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/50 dark:hover:text-zinc-100'
            }`}
          >
            <Sparkles
              className={`h-4 w-4 shrink-0 ${
                activeChannel === 'credits'
                  ? 'text-[#FFB800]'
                  : 'text-zinc-400 dark:text-zinc-500'
              }`}
              aria-hidden="true"
            />
            <span>Credits</span>
          </button>
        </div>

        {/* Dedicated Owner Hub Section (visible ONLY when is_owner === true) */}
        {isVipFounder ? (
          <>
            <div className="my-3.5 border-t border-[#FFB800]/30" />
            <div className="space-y-1">
              <p className="px-3 pb-1 font-mono text-[10px] font-extrabold uppercase tracking-wider text-amber-700 dark:text-[#FFB800]">
                Owner
              </p>
              <button
                type="button"
                onClick={() => handleChannelClick('owner')}
                className={`flex min-h-[40px] w-full items-center justify-between rounded-xl border px-3 text-xs font-bold transition-colors ${
                  activeChannel === 'owner'
                    ? 'border-[#FFB800]/65 bg-[#FFB800]/18 text-amber-900 dark:text-[#FFB800]'
                    : 'border-transparent text-amber-800 hover:border-[#FFB800]/35 hover:bg-[#FFB800]/10 dark:text-amber-300 dark:hover:text-[#FFB800]'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Crown className="h-4 w-4 shrink-0 text-[#FFB800]" aria-hidden="true" />
                  <span className="truncate">Owner Hub</span>
                </span>
                {ownerPendingCount > 0 ? (
                  <span className="rounded-full bg-[#FFB800] px-1.5 py-0.5 font-mono text-[10px] font-extrabold tabular-nums text-[#05080d]">
                    {ownerPendingCount > 99 ? '99+' : ownerPendingCount}
                  </span>
                ) : null}
              </button>
            </div>
          </>
        ) : null}
      </nav>

      {/* Subtle Site Feedback Trigger */}
      <div className="px-3 pb-2">
        <button
          type="button"
          onClick={() => {
            onCloseMobileDrawer();
            onOpenSiteFeedback();
          }}
          className="flex min-h-[36px] w-full items-center gap-2 rounded-xl border border-zinc-200/80 bg-white/70 px-3 text-[11px] font-semibold text-zinc-600 transition-colors hover:border-[var(--aftloz-accent-border)] hover:text-zinc-900 dark:border-zinc-800 dark:bg-[var(--aftloz-bg)]/80 dark:text-zinc-400 dark:hover:border-[var(--aftloz-accent-border)] dark:hover:text-zinc-100"
        >
          <MessageSquarePlus className="aftloz-accent-text h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">Suggest / Request Site Change</span>
        </button>
      </div>

      {/* Bottom user dock */}
      <div className="shrink-0 border-t border-zinc-200 bg-zinc-100/60 p-3 dark:border-[#1f2432] dark:bg-[var(--aftloz-rail)]">
        {user && profile ? (
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => handleChannelClick('profile')}
              title={`Open /${profile.username ?? 'profile'}`}
              className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl p-1 text-left hover:bg-zinc-200/70 dark:hover:bg-zinc-800/70"
            >
              <UserAvatar
                username={profile.username}
                avatarUrl={profile.avatar_url}
                size="sm"
                className={isVipFounder ? 'border-[#FFB800]' : ''}
              />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1 truncate text-xs font-bold text-zinc-900 dark:text-white">
                  <span className="truncate">{displayName}</span>
                  {isVipFounder ? (
                    <Crown
                      className="h-3 w-3 shrink-0 text-[#FFB800]"
                      aria-label="Founder"
                    />
                  ) : null}
                </span>
                <span className="mt-0.5 flex items-center gap-1.5 truncate text-[10px] text-zinc-500 dark:text-zinc-400">
                  {handleTag ? <span className="truncate font-mono">{handleTag}</span> : null}
                  <ProviderBadge provider={provider ?? profile.provider} compact />
                </span>
              </span>
            </button>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => handleChannelClick('settings')}
                aria-label="Open settings"
                className={`flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl transition-colors ${
                  activeChannel === 'settings'
                    ? 'aftloz-accent-soft border'
                    : 'text-zinc-500 hover:bg-zinc-200/80 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white'
                }`}
              >
                <Settings className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => void onSignOut()}
                aria-label="Sign out"
                className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl text-zinc-500 hover:bg-[#FF4D5A]/15 hover:text-[#FF4D5A] dark:text-zinc-400"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onCloseMobileDrawer();
                onOpenSignIn();
              }}
              className="aftloz-accent-bg flex min-h-[40px] flex-1 items-center justify-center gap-2 rounded-xl px-3 text-xs font-extrabold shadow-md hover:brightness-110"
            >
              <LogIn className="h-4 w-4" aria-hidden="true" />
              <span>Sign In</span>
            </button>

            <button
              type="button"
              onClick={() => handleChannelClick('settings')}
              aria-label="Open settings"
              className={`flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-xl border transition-colors ${
                activeChannel === 'settings'
                  ? 'aftloz-accent-soft'
                  : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-[var(--aftloz-surface)] dark:text-zinc-300 dark:hover:bg-zinc-800'
              }`}
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      <aside
        aria-label="AFTLOZ navigation"
        aria-hidden={!desktopPanelOpen}
        className={`sticky top-0 hidden h-screen shrink-0 flex-col overflow-hidden border-zinc-200 bg-zinc-50 transition-all duration-300 ease-in-out md:flex dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)] ${
          desktopPanelOpen
            ? 'w-[236px] border-r opacity-100'
            : 'w-0 border-r-0 opacity-0 pointer-events-none'
        }`}
      >
        <div className="h-full w-[236px]">{renderChannelPanelContent(false)}</div>
      </aside>

      {mobileDrawerOpen ? (
        <div
          className="fixed inset-0 z-50 flex md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div
            onClick={onCloseMobileDrawer}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
          />
          <aside className="relative z-10 flex h-full w-[272px] max-w-[85vw] flex-col border-r border-zinc-200 bg-zinc-50 shadow-2xl dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]">
            {renderChannelPanelContent(true)}
          </aside>
        </div>
      ) : null}
    </>
  );
}
