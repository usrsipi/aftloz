import type {User} from '@supabase/supabase-js';
import {
  ArrowLeftRight,
  Crown,
  FileText,
  Heart,
  Home,
  LogIn,
  LogOut,
  MessageSquarePlus,
  Music2,
  Radio,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import {getDisplayName, getHandleTag} from '../../lib/profileDisplay';
import type {AppRoute} from '../../lib/routing';
import type {AuthProviderType, Profile} from '../../types/database';
import {AftlozLogo} from './AftlozLogo';
import {PWAInstallButton} from '../pwa/PWAInstallButton';
import {ProviderBadge} from './ProviderBadge';
import {UserAvatar} from './UserAvatar';

export type SidebarChannel =
  | 'home'
  | 'demos'
  | 'trades'
  | 'sirens'
  | 'crews'
  | 'notifications'
  | 'messages'
  | 'owner'
  | 'profile'
  | 'settings';

interface DiscordSidebarProps {
  user: User | null;
  profile: Profile | null;
  provider: AuthProviderType | null;
  route: AppRoute;
  totalDemosCount: number;
  incomingTradesCount?: number;
  ongoingDisputesCount?: number;
  ownerPendingCount: number;
  desktopPanelOpen: boolean;
  mobileDrawerOpen: boolean;
  onCloseMobileDrawer: () => void;
  onSelectChannel: (channel: SidebarChannel) => void;
  onOpenSignIn: (reason?: string) => void;
  onOpenSiteFeedback: () => void;
  onOpenSupportModal: () => void;
  onOpenTerms?: (section?: 'terms' | 'privacy' | 'dmca') => void;
  onSignOut: () => Promise<void>;
}

export function DiscordSidebar({
  user,
  profile,
  provider,
  route,
  totalDemosCount,
  incomingTradesCount = 0,
  ongoingDisputesCount = 0,
  ownerPendingCount,
  desktopPanelOpen,
  mobileDrawerOpen,
  onCloseMobileDrawer,
  onSelectChannel,
  onOpenSignIn,
  onOpenSiteFeedback,
  onOpenSupportModal,
  onOpenTerms,
  onSignOut,
}: DiscordSidebarProps) {
  const activeChannel: SidebarChannel | 'public' =
    route.kind === 'home'
      ? 'home'
      : route.kind === 'tradez'
        ? 'demos'
        : route.kind === 'trades'
          ? 'trades'
          : route.kind === 'sirens'
            ? 'sirens'
            : route.kind === 'crews'
              ? 'crews'
              : route.kind === 'notifications'
                ? 'notifications'
                : route.kind === 'messages'
                  ? 'messages'
                  : route.kind === 'owner'
                    ? 'owner'
                    : route.kind === 'settings' || route.kind === 'credits'
                      ? 'settings'
                      : 'public';

  const handleChannelClick = (channel: SidebarChannel) => {
    onSelectChannel(channel);
    onCloseMobileDrawer();
  };

  const isOwnerUser = profile?.is_owner === true;
  const displayName = profile ? getDisplayName(profile, '@member') : '@member';
  const handleTag = profile ? getHandleTag(profile) : null;

  const renderNavItem = ({
    id,
    label,
    icon: Icon,
    badge,
    badgeTone = 'accent',
    statusTag,
    isMobileDrawer,
  }: {
    id: SidebarChannel;
    label: string;
    icon: typeof Home;
    badge?: number;
    badgeTone?: 'accent' | 'danger' | 'muted' | 'gold';
    statusTag?: string;
    isMobileDrawer: boolean;
  }) => {
    const active = activeChannel === id;
    const layoutScope = isMobileDrawer ? 'sidebar-pill-mobile' : 'sidebar-pill-desktop';

    return (
      <button
        key={id}
        type="button"
        onClick={() => handleChannelClick(id)}
        className={`group relative flex min-h-[38px] w-full items-center justify-between rounded-xl px-3 text-xs font-semibold transition-colors ${
          active
            ? 'text-zinc-950 dark:text-white'
            : 'text-zinc-600 hover:bg-zinc-200/55 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/[0.045] dark:hover:text-zinc-100'
        }`}
      >
        {active ? (
          <motion.span
            layoutId={layoutScope}
            transition={{type: 'spring', stiffness: 440, damping: 34, mass: 0.8}}
            className="aftloz-accent-soft pointer-events-none absolute inset-0 rounded-xl border"
          />
        ) : null}

        <span className="relative z-10 flex items-center gap-2.5 truncate">
          <Icon
            className={`h-4 w-4 shrink-0 transition-transform duration-150 group-hover:scale-105 ${
              active
                ? 'aftloz-accent-text'
                : 'text-zinc-400 group-hover:text-zinc-700 dark:text-[#a1a1aa] dark:group-hover:text-zinc-200'
            }`}
            aria-hidden="true"
          />
          <span className="truncate">{label}</span>
        </span>

        <span className="relative z-10 flex shrink-0 items-center gap-1">
          {statusTag ? (
            <span className="rounded-full bg-rose-500 px-1.5 py-0.5 font-mono text-[9px] font-extrabold uppercase tracking-wider text-white">
              {statusTag}
            </span>
          ) : null}
          {typeof badge === 'number' && badge > 0 ? (
            <span
              className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-extrabold tabular-nums ${
                badgeTone === 'danger'
                  ? 'bg-rose-500 text-white'
                  : badgeTone === 'gold'
                    ? 'bg-amber-400 text-[#09090b]'
                    : badgeTone === 'muted'
                      ? 'bg-zinc-200/80 text-zinc-600 dark:bg-white/[0.07] dark:text-zinc-400'
                      : 'aftloz-accent-bg'
              }`}
            >
              {badge > 99 ? '99+' : badge}
            </span>
          ) : null}
        </span>
      </button>
    );
  };

  const renderChannelPanelContent = (isMobileDrawer: boolean) => (
    <div className="flex h-full flex-col">
      {isMobileDrawer ? (
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-zinc-200/80 px-4 dark:border-white/[0.07]">
          <button
            type="button"
            onClick={() => handleChannelClick('home')}
            className="flex min-w-0 items-center gap-2 text-left text-zinc-900 dark:text-white"
          >
            <AftlozLogo size="sm" showWordmark />
          </button>

          <button
            type="button"
            onClick={onCloseMobileDrawer}
            aria-label="Close navigation drawer"
            className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/[0.06] dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      {/* Navigation */}
      <nav aria-label="Primary navigation" className="flex-1 overflow-y-auto px-3 py-3.5">
        <div className="space-y-1">
          {renderNavItem({
            id: 'home',
            label: 'Home',
            icon: Home,
            isMobileDrawer,
          })}
        </div>

        {/* Music & Trading */}
        <div className="mt-4">
          <p className="px-3 pb-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-400 dark:text-[#a1a1aa]">
            Studio
          </p>
          <div className="space-y-1">
            {renderNavItem({
              id: 'demos',
              label: 'Live Feed',
              icon: Music2,
              badge: totalDemosCount,
              badgeTone: 'muted',
              isMobileDrawer,
            })}
            {renderNavItem({
              id: 'trades',
              label: 'Trades',
              icon: ArrowLeftRight,
              badge: incomingTradesCount,
              badgeTone: 'accent',
              statusTag: ongoingDisputesCount > 0 ? 'Dispute' : undefined,
              isMobileDrawer,
            })}
            {renderNavItem({
              id: 'sirens',
              label: 'Siren Battles',
              icon: Radio,
              isMobileDrawer,
            })}
          </div>
        </div>

        <div className="my-3.5 border-t border-zinc-200/70 dark:border-white/[0.06]" />

        <div className="space-y-1">
          {renderNavItem({
            id: 'crews',
            label: 'Community Crew',
            icon: ShieldCheck,
            isMobileDrawer,
          })}
        </div>

        {/* Dedicated Owner Hub Section (visible ONLY when is_owner === true) */}
        {isOwnerUser ? (
          <>
            <div className="my-3.5 border-t border-zinc-200/70 dark:border-white/[0.07]" />
            <div className="space-y-1">
              <p className="px-3 pb-1 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-400 dark:text-[#a1a1aa]">
                Owner
              </p>
              <button
                type="button"
                onClick={() => handleChannelClick('owner')}
                className={`flex min-h-[38px] w-full items-center justify-between rounded-lg border px-3 text-xs font-semibold transition-colors ${
                  activeChannel === 'owner'
                    ? 'border-amber-500/35 bg-amber-500/10 text-amber-800 dark:border-amber-400/30 dark:text-amber-300'
                    : 'border-transparent text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/[0.05] dark:hover:text-zinc-100'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Crown className="h-4 w-4 shrink-0 text-[#F59E0B]" aria-hidden="true" />
                  <span className="truncate">Owner Hub</span>
                </span>
                {ownerPendingCount > 0 ? (
                  <span className="rounded-full bg-[#F59E0B] px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums text-zinc-950">
                    {ownerPendingCount > 99 ? '99+' : ownerPendingCount}
                  </span>
                ) : null}
              </button>
            </div>
          </>
        ) : null}
      </nav>

      {/* Muted Footer Links */}
      <div className="space-y-0.5 border-t border-zinc-200/70 px-3 py-2 dark:border-white/[0.07]">
        <PWAInstallButton variant="footer" />
        <button
          type="button"
          onClick={() => {
            onCloseMobileDrawer();
            onOpenSupportModal();
          }}
          className="flex min-h-[30px] w-full items-center gap-2 rounded-lg px-3 text-[11px] font-medium text-zinc-400 transition-colors hover:text-zinc-900 dark:text-[#a1a1aa] dark:hover:text-zinc-200"
        >
          <Heart className="h-3 w-3 shrink-0 opacity-75" aria-hidden="true" />
          <span className="truncate">Support Aftloz</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onCloseMobileDrawer();
            onOpenSiteFeedback();
          }}
          className="flex min-h-[30px] w-full items-center gap-2 rounded-lg px-3 text-[11px] font-medium text-zinc-400 transition-colors hover:text-zinc-900 dark:text-[#a1a1aa] dark:hover:text-zinc-200"
        >
          <MessageSquarePlus className="h-3 w-3 shrink-0 opacity-75" aria-hidden="true" />
          <span className="truncate">Suggest / Report</span>
        </button>

        {onOpenTerms ? (
          <button
            type="button"
            onClick={() => {
              onCloseMobileDrawer();
              onOpenTerms('terms');
            }}
            className="flex min-h-[30px] w-full items-center gap-2 rounded-lg px-3 text-[11px] font-medium text-zinc-400 transition-colors hover:text-zinc-900 dark:text-[#a1a1aa] dark:hover:text-zinc-200"
          >
            <FileText className="h-3 w-3 shrink-0 opacity-75" aria-hidden="true" />
            <span className="truncate">Terms · Privacy · DMCA</span>
          </button>
        ) : null}
      </div>

      {/* Bottom user dock */}
      <div className="shrink-0 border-t border-zinc-200/70 bg-zinc-100/60 p-3 dark:border-white/[0.06] dark:bg-[var(--aftloz-bg)]/55">
        {user && profile ? (
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => handleChannelClick('profile')}
              title={`Open @${profile.username ?? 'profile'}`}
              className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl p-1 text-left transition-opacity hover:bg-zinc-200/70 hover:opacity-95 dark:hover:bg-white/[0.06]"
            >
              <UserAvatar
                username={profile.username}
                avatarUrl={profile.avatar_url}
                size="sm"
                isOwner={isOwnerUser}
              />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1 truncate text-xs font-bold text-zinc-900 dark:text-white">
                  <span className={`truncate ${isOwnerUser ? 'aftloz-owner-rainbow font-extrabold' : ''}`}>
                    {displayName}
                  </span>
                  {isOwnerUser ? (
                    <Crown
                      className="h-3 w-3 shrink-0 text-[#FFB800]"
                      aria-label="Owner"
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
                className={`flex min-h-[34px] min-w-[34px] items-center justify-center rounded-xl transition-colors ${
                  activeChannel === 'settings'
                    ? 'aftloz-accent-soft border'
                    : 'text-zinc-500 hover:bg-zinc-200/80 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/[0.08] dark:hover:text-white'
                }`}
              >
                <Settings className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => void onSignOut()}
                aria-label="Sign out"
                className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded-xl text-zinc-500 transition-colors hover:bg-[#FF4D5A]/15 hover:text-[#FF4D5A] dark:text-zinc-400"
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
              className="aftloz-accent-bg flex min-h-[38px] flex-1 items-center justify-center gap-2 rounded-xl px-3 text-xs font-extrabold shadow-md transition-all hover:brightness-110"
            >
              <LogIn className="h-4 w-4" aria-hidden="true" />
              <span>Sign In</span>
            </button>

            <button
              type="button"
              onClick={() => handleChannelClick('settings')}
              aria-label="Open settings"
              className={`flex min-h-[38px] min-w-[38px] shrink-0 items-center justify-center rounded-xl border transition-colors ${
                activeChannel === 'settings'
                  ? 'aftloz-accent-soft'
                  : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-100 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)] dark:text-zinc-300 dark:hover:bg-white/[0.06]'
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
        inert={!desktopPanelOpen ? true : undefined}
        className={`hidden shrink-0 flex-col overflow-hidden border-zinc-200/75 bg-zinc-50/90 transition-[width,opacity] duration-250 ease-out md:sticky md:top-14 md:flex md:h-[calc(100dvh-3.5rem)] dark:border-white/[0.06] dark:bg-[var(--aftloz-rail)]/90 ${
          desktopPanelOpen
            ? 'w-[228px] border-r opacity-100'
            : 'invisible pointer-events-none w-0 border-r-0 opacity-0'
        }`}
      >
        <div className="h-full w-[228px]">{renderChannelPanelContent(false)}</div>
      </aside>

      <AnimatePresence>
        {mobileDrawerOpen ? (
          <div
            className="fixed inset-0 z-50 flex md:hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Navigation menu"
          >
            <motion.div
              initial={{opacity: 0}}
              animate={{opacity: 1}}
              exit={{opacity: 0}}
              transition={{duration: 0.2}}
              onClick={onCloseMobileDrawer}
              className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            />
            <motion.aside
              initial={{x: '-100%'}}
              animate={{x: 0}}
              exit={{x: '-100%'}}
              transition={{type: 'spring', stiffness: 380, damping: 34}}
              className="relative z-10 flex h-full w-[272px] max-w-[85vw] flex-col border-r border-zinc-200/75 bg-zinc-50 shadow-2xl dark:border-white/[0.06] dark:bg-[var(--aftloz-rail)]"
            >
              {renderChannelPanelContent(true)}
            </motion.aside>
          </div>
        ) : null}
      </AnimatePresence>
    </>
  );
}
