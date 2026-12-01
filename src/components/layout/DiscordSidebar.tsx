import type {User} from '@supabase/supabase-js';
import {
  Crown,
  FileAudio,
  Film,
  LogIn,
  LogOut,
  MessageCircle,
  Settings,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import type {AppRoute} from '../../lib/routing';
import type {AuthProviderType, MediaType, Profile} from '../../types/database';
import {AftlozLogo} from './AftlozLogo';
import {UserAvatar} from './UserAvatar';

interface DiscordSidebarProps {
  user: User | null;
  profile: Profile | null;
  provider: AuthProviderType | null;
  route: AppRoute;
  activeMediaTab: MediaType;
  audioCount: number;
  videoCount: number;
  unreadDmsCount: number;
  desktopPanelOpen: boolean;
  mobileDrawerOpen: boolean;
  onCloseMobileDrawer: () => void;
  onSelectChannel: (
    channel:
      | 'audio'
      | 'video'
      | 'crews'
      | 'messages'
      | 'profile'
      | 'settings'
      | 'credits',
  ) => void;
  onOpenSignIn: (reason?: string) => void;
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
  unreadDmsCount,
  desktopPanelOpen,
  mobileDrawerOpen,
  onCloseMobileDrawer,
  onSelectChannel,
  onOpenSignIn,
  onSignOut,
}: DiscordSidebarProps) {
  const isTradezRoute = route.kind === 'home' || route.kind === 'tradez';
  const activeChannel:
    | 'audio'
    | 'video'
    | 'crews'
    | 'messages'
    | 'settings'
    | 'credits'
    | 'public' = isTradezRoute
    ? activeMediaTab === 'video'
      ? 'video'
      : 'audio'
    : route.kind === 'crews'
      ? 'crews'
      : route.kind === 'messages'
        ? 'messages'
        : route.kind === 'settings'
          ? 'settings'
          : route.kind === 'credits'
            ? 'credits'
            : 'public';

  const handleChannelClick = (
    channel:
      | 'audio'
      | 'video'
      | 'crews'
      | 'messages'
      | 'profile'
      | 'settings'
      | 'credits',
  ) => {
    onSelectChannel(channel);
    onCloseMobileDrawer();
  };

  const isVipFounder = profile?.is_owner === true;

  const renderChannelPanelContent = (isMobileDrawer: boolean) => (
    <div className="flex h-full flex-col">
      {/* Brand header */}
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-zinc-200 px-4 dark:border-[#1f2432]">
        <button
          type="button"
          onClick={() => handleChannelClick('audio')}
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

      {/* Scrollable navigation */}
      <div className="flex-1 space-y-6 overflow-y-auto px-3 py-4">
        <div>
          <p className="px-2 text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Tradez
          </p>
          <div className="mt-1.5 space-y-1">
            <button
              type="button"
              onClick={() => handleChannelClick('audio')}
              className={`flex min-h-[42px] w-full items-center justify-between rounded-xl px-3 text-xs font-semibold transition-colors ${
                activeChannel === 'audio'
                  ? 'bg-[#00F0FF]/14 text-cyan-700 dark:bg-[#00F0FF]/14 dark:text-white'
                  : 'text-zinc-600 hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/60 dark:hover:text-zinc-100'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <FileAudio
                  className={`h-4 w-4 shrink-0 ${
                    activeChannel === 'audio'
                      ? 'text-[#00F0FF]'
                      : 'text-zinc-400 dark:text-zinc-500'
                  }`}
                  aria-hidden="true"
                />
                <span className="truncate">Audio Trades</span>
              </span>
              <span className="rounded-md bg-zinc-200/80 px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                {audioCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleChannelClick('video')}
              className={`flex min-h-[42px] w-full items-center justify-between rounded-xl px-3 text-xs font-semibold transition-colors ${
                activeChannel === 'video'
                  ? 'bg-[#00F0FF]/14 text-cyan-700 dark:bg-[#00F0FF]/14 dark:text-white'
                  : 'text-zinc-600 hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/60 dark:hover:text-zinc-100'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <Film
                  className={`h-4 w-4 shrink-0 ${
                    activeChannel === 'video'
                      ? 'text-[#00F0FF]'
                      : 'text-zinc-400 dark:text-zinc-500'
                  }`}
                  aria-hidden="true"
                />
                <span className="truncate">Video Snippets</span>
              </span>
              <span className="rounded-md bg-zinc-200/80 px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                {videoCount}
              </span>
            </button>
          </div>
        </div>

        <div>
          <p className="px-2 text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Community
          </p>
          <div className="mt-1.5 space-y-1">
            <button
              type="button"
              onClick={() => handleChannelClick('messages')}
              className={`flex min-h-[42px] w-full items-center justify-between rounded-xl px-3 text-xs font-semibold transition-colors ${
                activeChannel === 'messages'
                  ? 'bg-[#00F0FF]/14 text-cyan-700 dark:bg-[#00F0FF]/14 dark:text-white'
                  : 'text-zinc-600 hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/60 dark:hover:text-zinc-100'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <MessageCircle
                  className={`h-4 w-4 shrink-0 ${
                    activeChannel === 'messages'
                      ? 'text-[#00F0FF]'
                      : 'text-zinc-400 dark:text-zinc-500'
                  }`}
                  aria-hidden="true"
                />
                <span className="truncate">Messages</span>
              </span>
              {unreadDmsCount > 0 ? (
                <span className="rounded-full bg-[#00F0FF] px-1.5 py-0.5 font-mono text-[10px] font-extrabold tabular-nums text-[#05080d]">
                  {unreadDmsCount > 99 ? '99+' : unreadDmsCount}
                </span>
              ) : null}
            </button>

            <button
              type="button"
              onClick={() => handleChannelClick('crews')}
              className={`flex min-h-[42px] w-full items-center gap-2.5 rounded-xl px-3 text-xs font-semibold transition-colors ${
                activeChannel === 'crews'
                  ? 'bg-[#FFB800]/15 text-amber-700 dark:bg-[#FFB800]/15 dark:text-[#FFB800]'
                  : 'text-zinc-600 hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/60 dark:hover:text-zinc-100'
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
              <span>Crews</span>
            </button>

            <button
              type="button"
              onClick={() => handleChannelClick('credits')}
              className={`flex min-h-[42px] w-full items-center gap-2.5 rounded-xl px-3 text-xs font-semibold transition-colors ${
                activeChannel === 'credits'
                  ? 'bg-[#FFB800]/15 text-amber-700 dark:bg-[#FFB800]/15 dark:text-[#FFB800]'
                  : 'text-zinc-600 hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/60 dark:hover:text-zinc-100'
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
        </div>
      </div>

      {/* Bottom Discord-style user dock (Click user card to open /:username) */}
      <div className="shrink-0 border-t border-zinc-200 bg-zinc-100/75 p-3 dark:border-[#1f2432] dark:bg-[var(--aftloz-rail)]">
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
                  <span className="truncate">
                    @{profile.username ?? 'member'}
                  </span>
                  {isVipFounder ? (
                    <Crown
                      className="h-3 w-3 shrink-0 text-[#FFB800]"
                      aria-label="Founder"
                    />
                  ) : null}
                </span>
                <span className="block truncate text-[10px] font-medium capitalize text-zinc-500 dark:text-zinc-400">
                  {provider ?? 'AFTLOZ'} session
                </span>
              </span>
            </button>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => handleChannelClick('settings')}
                aria-label="Open settings"
                className={`flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl transition-colors ${
                  activeChannel === 'settings'
                    ? 'bg-[#00F0FF]/15 text-[#00F0FF]'
                    : 'text-zinc-500 hover:bg-zinc-200/80 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white'
                }`}
              >
                <Settings className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => void onSignOut()}
                aria-label="Sign out"
                className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl text-zinc-500 hover:bg-[#FF4D5A]/15 hover:text-[#FF4D5A] dark:text-zinc-400"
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
              className="flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#00F0FF] px-3 text-xs font-extrabold text-[#05080d] shadow-md shadow-[#00F0FF]/20 hover:brightness-110"
            >
              <LogIn className="h-4 w-4" aria-hidden="true" />
              <span>Sign In</span>
            </button>

            <button
              type="button"
              onClick={() => handleChannelClick('settings')}
              aria-label="Open settings"
              className={`flex min-h-[42px] min-w-[42px] shrink-0 items-center justify-center rounded-xl border transition-colors ${
                activeChannel === 'settings'
                  ? 'border-[#00F0FF]/50 bg-[#00F0FF]/15 text-[#00F0FF]'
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
      {/* Single Clean Desktop Sidebar with smooth transition */}
      <aside
        aria-label="AFTLOZ navigation"
        aria-hidden={!desktopPanelOpen}
        className={`sticky top-0 hidden h-screen shrink-0 flex-col overflow-hidden border-zinc-200 bg-zinc-50 transition-all duration-300 ease-in-out md:flex dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)] ${
          desktopPanelOpen
            ? 'w-[248px] border-r opacity-100'
            : 'w-0 border-r-0 opacity-0 pointer-events-none'
        }`}
      >
        <div className="h-full w-[248px]">{renderChannelPanelContent(false)}</div>
      </aside>

      {/* Mobile Slide-Over Navigation Drawer */}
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
          <aside className="relative z-10 flex h-full w-[280px] max-w-[85vw] flex-col border-r border-zinc-200 bg-zinc-50 shadow-2xl dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]">
            {renderChannelPanelContent(true)}
          </aside>
        </div>
      ) : null}
    </>
  );
}
