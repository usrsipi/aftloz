import {
  Hash,
  LogIn,
  Menu,
  PanelLeft,
  Plus,
  Radio,
  Settings,
  Sparkles,
  User as UserIcon,
} from 'lucide-react';
import type {AppRoute} from '../../lib/routing';
import type {MediaType} from '../../types/database';
import {AftlozLogo} from './AftlozLogo';

interface NavbarProps {
  isSignedIn: boolean;
  route: AppRoute;
  activeMediaTab: MediaType;
  desktopPanelOpen: boolean;
  onToggleDesktopPanel: () => void;
  onOpenMobileDrawer: () => void;
  onNavigate: (route: AppRoute) => void;
  onOpenDrop: () => void;
  onOpenProfile: () => void;
  onOpenSignIn: () => void;
}

export function Navbar({
  isSignedIn,
  route,
  activeMediaTab,
  desktopPanelOpen,
  onToggleDesktopPanel,
  onOpenMobileDrawer,
  onNavigate,
  onOpenDrop,
  onOpenProfile,
  onOpenSignIn,
}: NavbarProps) {
  const channelTitle =
    route.kind === 'public-profile'
      ? `@${route.username}`
      : route.kind === 'profile'
        ? 'profile'
        : route.kind === 'settings'
          ? 'settings'
          : route.kind === 'credits'
            ? 'credits'
            : activeMediaTab === 'video'
              ? 'video-snippets'
              : 'audio-tradez';

  const activeMobileTab =
    route.kind === 'profile'
      ? 'profile'
      : route.kind === 'settings'
        ? 'settings'
        : route.kind === 'credits'
          ? 'credits'
          : 'tradez';

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-zinc-200 bg-white/90 backdrop-blur-md dark:border-[#1f2432] dark:bg-[var(--aftloz-bg)]/90">
        <div className="flex h-14 items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            {/* Mobile drawer button */}
            <button
              type="button"
              onClick={onOpenMobileDrawer}
              aria-label="Open navigation menu"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 md:hidden dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)] dark:text-zinc-200"
            >
              <Menu className="h-5 w-5" />
            </button>

            {/* Desktop channel panel toggle */}
            <button
              type="button"
              onClick={onToggleDesktopPanel}
              aria-label={desktopPanelOpen ? 'Collapse channels sidebar' : 'Expand channels sidebar'}
              title={desktopPanelOpen ? 'Collapse channels' : 'Expand channels'}
              className="hidden min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 md:flex dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)] dark:text-zinc-300 dark:hover:text-white"
            >
              <PanelLeft className="h-4 w-4" />
            </button>

            {/* Mobile Logo */}
            <button
              type="button"
              onClick={() => onNavigate({kind: 'tradez'})}
              className="flex items-center text-zinc-900 md:hidden dark:text-white"
            >
              <AftlozLogo size="sm" showWordmark />
            </button>

            {/* Desktop Channel Title */}
            <div className="hidden min-w-0 items-center gap-2 md:flex">
              <Hash className="h-4 w-4 shrink-0 text-[#00F0FF]" aria-hidden="true" />
              <span className="truncate font-display text-sm font-extrabold tracking-tight text-zinc-900 dark:text-white">
                {channelTitle}
              </span>
              <span className="hidden text-xs text-zinc-400 lg:inline dark:text-zinc-500">
                — All For The Love Of Zounds
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isSignedIn ? (
              <button
                type="button"
                onClick={onOpenDrop}
                className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#00F0FF] px-3.5 text-xs font-extrabold text-[#05080d] shadow-md shadow-[#00F0FF]/20 transition-all hover:brightness-110 active:scale-[0.98] whitespace-nowrap shrink-0 sm:px-4 sm:text-sm"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Drop a Demo</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenSignIn}
                className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#00F0FF] px-3.5 text-xs font-extrabold text-[#05080d] shadow-md shadow-[#00F0FF]/20 transition-all hover:brightness-110 active:scale-[0.98] whitespace-nowrap shrink-0 sm:px-4 sm:text-sm"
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
            onClick={() => onNavigate({kind: 'tradez'})}
            className={`flex h-full min-h-[44px] flex-col items-center justify-center gap-1 text-[10px] font-semibold transition-colors ${
              activeMobileTab === 'tradez'
                ? 'text-cyan-600 dark:text-[#00F0FF]'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            <Radio className="h-5 w-5" aria-hidden="true" />
            <span>Tradez</span>
          </button>

          <button
            type="button"
            onClick={onOpenDrop}
            className="flex h-full min-h-[44px] flex-col items-center justify-center gap-1 text-[10px] font-bold text-amber-600 dark:text-[#FFB800]"
          >
            <Plus className="h-5 w-5" aria-hidden="true" />
            <span>Drop</span>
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

          <button
            type="button"
            onClick={() => onNavigate({kind: 'settings'})}
            className={`flex h-full min-h-[44px] flex-col items-center justify-center gap-1 text-[10px] font-semibold transition-colors ${
              activeMobileTab === 'settings'
                ? 'text-cyan-600 dark:text-[#00F0FF]'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            <Settings className="h-5 w-5" aria-hidden="true" />
            <span>Settings</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate({kind: 'credits'})}
            className={`flex h-full min-h-[44px] flex-col items-center justify-center gap-1 text-[10px] font-semibold transition-colors ${
              activeMobileTab === 'credits'
                ? 'text-amber-600 dark:text-[#FFB800]'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            <Sparkles className="h-5 w-5" aria-hidden="true" />
            <span>Credits</span>
          </button>
        </div>
      </nav>
    </>
  );
}
