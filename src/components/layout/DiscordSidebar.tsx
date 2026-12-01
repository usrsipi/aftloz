import type {User} from '@supabase/supabase-js';
import {
  Clock,
  Film,
  Flame,
  Hash,
  LogIn,
  LogOut,
  Plus,
  Settings,
  Sparkles,
  User as UserIcon,
  Volume2,
  X,
} from 'lucide-react';
import {UPLOAD_COOLDOWN_CONFIG} from '../../config/rateLimits';
import type {AppRoute} from '../../lib/routing';
import type {AuthProviderType, MediaType, Profile} from '../../types/database';
import {AftlozLogo} from './AftlozLogo';
import {UserAvatar} from './UserAvatar';

export type FeedSortOrder = 'newest' | 'top';

interface DiscordSidebarProps {
  user: User | null;
  profile: Profile | null;
  provider: AuthProviderType | null;
  route: AppRoute;
  activeMediaTab: MediaType;
  sortBy: FeedSortOrder;
  audioCount: number;
  videoCount: number;
  totalReactions: number;
  creatorCount: number;
  desktopPanelOpen: boolean;
  mobileDrawerOpen: boolean;
  onCloseMobileDrawer: () => void;
  onSelectChannel: (channel: 'audio' | 'video' | 'profile' | 'settings' | 'credits') => void;
  onChangeSort: (sort: FeedSortOrder) => void;
  onOpenDrop: () => void;
  onOpenSignIn: (reason?: string) => void;
  onSignOut: () => Promise<void>;
}

export function DiscordSidebar({
  user,
  profile,
  provider,
  route,
  activeMediaTab,
  sortBy,
  audioCount,
  videoCount,
  totalReactions,
  creatorCount,
  desktopPanelOpen,
  mobileDrawerOpen,
  onCloseMobileDrawer,
  onSelectChannel,
  onChangeSort,
  onOpenDrop,
  onOpenSignIn,
  onSignOut,
}: DiscordSidebarProps) {
  const isTradezRoute = route.kind === 'home' || route.kind === 'tradez';
  const activeChannel: 'audio' | 'video' | 'profile' | 'settings' | 'credits' | 'public' =
    isTradezRoute
      ? activeMediaTab === 'video'
        ? 'video'
        : 'audio'
      : route.kind === 'profile'
        ? 'profile'
        : route.kind === 'settings'
          ? 'settings'
          : route.kind === 'credits'
            ? 'credits'
            : 'public';

  const railItems = [
    {
      id: 'audio' as const,
      label: '#audio-tradez',
      icon: Volume2,
      active: activeChannel === 'audio',
    },
    {
      id: 'video' as const,
      label: '#video-snippets',
      icon: Film,
      active: activeChannel === 'video',
    },
    {
      id: 'profile' as const,
      label: '#profile',
      icon: UserIcon,
      active: activeChannel === 'profile',
    },
    {
      id: 'settings' as const,
      label: '#settings',
      icon: Settings,
      active: activeChannel === 'settings',
    },
    {
      id: 'credits' as const,
      label: '#credits',
      icon: Sparkles,
      active: activeChannel === 'credits',
    },
  ];

  const handleChannelClick = (
    channel: 'audio' | 'video' | 'profile' | 'settings' | 'credits',
  ) => {
    onSelectChannel(channel);
    onCloseMobileDrawer();
  };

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
        ) : (
          <span className="rounded-md bg-[#00F0FF]/12 px-1.5 py-0.5 font-mono text-[10px] font-bold text-cyan-700 dark:text-[#00F0FF]">
            V1
          </span>
        )}
      </div>

      {/* Scrollable channels & crew stats */}
      <div className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        <div>
          <p className="px-2 text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Tradez Channels
          </p>
          <div className="mt-1.5 space-y-1">
            <button
              type="button"
              onClick={() => handleChannelClick('audio')}
              className={`flex min-h-[40px] w-full items-center justify-between rounded-xl px-2.5 text-xs font-semibold transition-colors ${
                activeChannel === 'audio'
                  ? 'bg-[#00F0FF]/14 text-cyan-700 dark:bg-[#00F0FF]/14 dark:text-white'
                  : 'text-zinc-600 hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/60 dark:hover:text-zinc-100'
              }`}
            >
              <span className="flex items-center gap-2 truncate">
                <Hash
                  className={`h-4 w-4 shrink-0 ${
                    activeChannel === 'audio'
                      ? 'text-[#00F0FF]'
                      : 'text-zinc-400 dark:text-zinc-500'
                  }`}
                  aria-hidden="true"
                />
                <span className="truncate">audio-tradez</span>
              </span>
              <span className="rounded-md bg-zinc-200/80 px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                {audioCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleChannelClick('video')}
              className={`flex min-h-[40px] w-full items-center justify-between rounded-xl px-2.5 text-xs font-semibold transition-colors ${
                activeChannel === 'video'
                  ? 'bg-[#00F0FF]/14 text-cyan-700 dark:bg-[#00F0FF]/14 dark:text-white'
                  : 'text-zinc-600 hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/60 dark:hover:text-zinc-100'
              }`}
            >
              <span className="flex items-center gap-2 truncate">
                <Hash
                  className={`h-4 w-4 shrink-0 ${
                    activeChannel === 'video'
                      ? 'text-[#00F0FF]'
                      : 'text-zinc-400 dark:text-zinc-500'
                  }`}
                  aria-hidden="true"
                />
                <span className="truncate">video-snippets</span>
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
              onClick={() => handleChannelClick('profile')}
              className={`flex min-h-[40px] w-full items-center gap-2 rounded-xl px-2.5 text-xs font-semibold transition-colors ${
                activeChannel === 'profile'
                  ? 'bg-[#00F0FF]/14 text-cyan-700 dark:bg-[#00F0FF]/14 dark:text-white'
                  : 'text-zinc-600 hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/60 dark:hover:text-zinc-100'
              }`}
            >
              <UserIcon
                className={`h-4 w-4 shrink-0 ${
                  activeChannel === 'profile'
                    ? 'text-[#00F0FF]'
                    : 'text-zinc-400 dark:text-zinc-500'
                }`}
                aria-hidden="true"
              />
              <span>profile</span>
            </button>

            <button
              type="button"
              onClick={() => handleChannelClick('settings')}
              className={`flex min-h-[40px] w-full items-center gap-2 rounded-xl px-2.5 text-xs font-semibold transition-colors ${
                activeChannel === 'settings'
                  ? 'bg-[#00F0FF]/14 text-cyan-700 dark:bg-[#00F0FF]/14 dark:text-white'
                  : 'text-zinc-600 hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/60 dark:hover:text-zinc-100'
              }`}
            >
              <Settings
                className={`h-4 w-4 shrink-0 ${
                  activeChannel === 'settings'
                    ? 'text-[#00F0FF]'
                    : 'text-zinc-400 dark:text-zinc-500'
                }`}
                aria-hidden="true"
              />
              <span>settings</span>
            </button>

            <button
              type="button"
              onClick={() => handleChannelClick('credits')}
              className={`flex min-h-[40px] w-full items-center gap-2 rounded-xl px-2.5 text-xs font-semibold transition-colors ${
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
              <span>credits</span>
            </button>
          </div>
        </div>

        <div>
          <p className="px-2 text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Feed Sort
          </p>
          <div className="mt-1.5 grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => {
                onChangeSort('newest');
                if (!isTradezRoute) handleChannelClick('audio');
                else onCloseMobileDrawer();
              }}
              className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border text-[11px] font-bold transition-colors ${
                sortBy === 'newest'
                  ? 'border-[#00F0FF]/50 bg-[#00F0FF]/12 text-cyan-700 dark:text-[#00F0FF]'
                  : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Newest</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onChangeSort('top');
                if (!isTradezRoute) handleChannelClick('audio');
                else onCloseMobileDrawer();
              }}
              className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border text-[11px] font-bold transition-colors ${
                sortBy === 'top'
                  ? 'border-[#FFB800]/50 bg-[#FFB800]/12 text-amber-700 dark:text-[#FFB800]'
                  : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              <Flame className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Top</span>
            </button>
          </div>
        </div>

        {/* Live Crew Stats */}
        <div className="rounded-xl border border-zinc-200 bg-white p-3.5 dark:border-[#1f2432] dark:bg-[var(--aftloz-bg)]">
          <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Crew Stats
          </p>
          <div className="mt-2.5 grid grid-cols-3 gap-2 text-center">
            <div>
              <p className="font-mono text-sm font-extrabold tabular-nums text-zinc-900 dark:text-white">
                {audioCount + videoCount}
              </p>
              <p className="text-[10px] text-zinc-500 dark:text-zinc-400">Drops</p>
            </div>
            <div>
              <p className="font-mono text-sm font-extrabold tabular-nums text-zinc-900 dark:text-white">
                {totalReactions}
              </p>
              <p className="text-[10px] text-zinc-500 dark:text-zinc-400">Reacts</p>
            </div>
            <div>
              <p className="font-mono text-sm font-extrabold tabular-nums text-zinc-900 dark:text-white">
                {creatorCount}
              </p>
              <p className="text-[10px] text-zinc-500 dark:text-zinc-400">Crew</p>
            </div>
          </div>
          <p className="mt-3 border-t border-zinc-200 pt-2.5 text-[11px] leading-relaxed text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
            Max 35 MB · {UPLOAD_COOLDOWN_CONFIG.MAX_POSTS_BEFORE_COOLDOWN} drops /{' '}
            {UPLOAD_COOLDOWN_CONFIG.ROLLING_WINDOW_MINUTES}m →{' '}
            {UPLOAD_COOLDOWN_CONFIG.COOLDOWN_MINUTES}m timer
          </p>
        </div>
      </div>

      {/* Bottom Discord-style user dock */}
      <div className="shrink-0 border-t border-zinc-200 bg-zinc-100/75 p-3 dark:border-[#1f2432] dark:bg-[var(--aftloz-rail)]">
        {user && profile ? (
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => handleChannelClick('profile')}
              className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl p-1 text-left hover:bg-zinc-200/70 dark:hover:bg-zinc-800/70"
            >
              <UserAvatar
                username={profile.username}
                avatarUrl={profile.avatar_url}
                size="sm"
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-bold text-zinc-900 dark:text-white">
                  @{profile.username ?? 'member'}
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
                className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-200/80 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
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
          <button
            type="button"
            onClick={() => {
              onCloseMobileDrawer();
              onOpenSignIn();
            }}
            className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-[#00F0FF] px-3 text-xs font-extrabold text-[#05080d] shadow-md shadow-[#00F0FF]/20 hover:brightness-110"
          >
            <LogIn className="h-4 w-4" aria-hidden="true" />
            <span>Sign In</span>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop / Tablet Far-Left Server Rail */}
      <aside
        aria-label="AFTLOZ workspace rail"
        className="sticky top-0 hidden h-screen w-[72px] shrink-0 flex-col items-center border-r border-zinc-200 bg-zinc-100 py-3 md:flex dark:border-[#1f2432] dark:bg-[var(--aftloz-rail)]"
      >
        <button
          type="button"
          onClick={() => onSelectChannel('audio')}
          title="AFTLOZ — All For The Love Of Zounds"
          aria-label="AFTLOZ Home"
          className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#00F0FF]/40 bg-[#11141c] text-white shadow-[0_0_24px_-6px_rgba(0,240,255,0.55)] transition-transform hover:scale-105 active:scale-95"
        >
          <AftlozLogo size="md" />
        </button>

        <div
          className="my-3 h-px w-8 bg-zinc-300 dark:bg-zinc-800"
          aria-hidden="true"
        />

        <nav
          aria-label="Quick navigation"
          className="flex flex-1 flex-col items-center gap-2.5"
        >
          {railItems.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.id} className="relative flex w-full items-center justify-center">
                {item.active ? (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 h-7 w-1 rounded-r-full bg-[#00F0FF] shadow-[0_0_10px_#00F0FF]"
                  />
                ) : null}
                <button
                  type="button"
                  onClick={() => onSelectChannel(item.id)}
                  title={item.label}
                  aria-label={item.label}
                  aria-current={item.active ? 'page' : undefined}
                  className={`flex h-11 w-11 items-center justify-center transition-all duration-150 ${
                    item.active
                      ? 'rounded-xl bg-[#00F0FF] text-[#05080d] shadow-md shadow-[#00F0FF]/30'
                      : 'rounded-2xl border border-zinc-200 bg-white text-zinc-600 hover:rounded-xl hover:border-[#00F0FF]/40 hover:text-zinc-900 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)] dark:text-zinc-400 dark:hover:text-white'
                  }`}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={onOpenDrop}
          title="Drop a Demo"
          aria-label="Drop a Demo"
          className="mt-2 flex h-11 w-11 items-center justify-center rounded-2xl border border-[#00F0FF]/40 bg-[#00F0FF]/12 text-cyan-700 transition-all hover:rounded-xl hover:bg-[#00F0FF] hover:text-[#05080d] dark:text-[#00F0FF]"
        >
          <Plus className="h-5 w-5" aria-hidden="true" />
        </button>
      </aside>

      {/* Desktop Collapsible Channel Sidebar */}
      {desktopPanelOpen ? (
        <aside
          aria-label="Channels and crew stats"
          className="sticky top-0 hidden h-screen w-[248px] shrink-0 flex-col border-r border-zinc-200 bg-zinc-50 md:flex dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]"
        >
          {renderChannelPanelContent(false)}
        </aside>
      ) : null}

      {/* Mobile Slide-Over Channel Drawer */}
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
