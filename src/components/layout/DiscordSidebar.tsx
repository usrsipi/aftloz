import type {User} from '@supabase/supabase-js';
import {
  ArrowLeftRight,
  Crown,
  FileText,
  Heart,
  Home,
  LogIn,
  LogOut,
  Megaphone,
  MessageSquare,
  MessageSquarePlus,
  Music2,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import {getDisplayName, getHandleTag} from '../../lib/profileDisplay';
import type {AppRoute} from '../../lib/routing';
import type {AuthProviderType, Profile} from '../../types/database';
import {AftlozLogo} from './AftlozLogo';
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
  unreadDmsCount?: number;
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
  unreadDmsCount = 0,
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
    badgeTone = 'muted',
    statusTag,
    isMobileDrawer,
  }: {
    id: SidebarChannel;
    label: string;
    icon: typeof Home;
    badge?: number;
    badgeTone?: 'accent' | 'danger' | 'muted';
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
        className={`group relative flex min-h-[36px] w-full items-center justify-between rounded-lg px-2.5 text-[13px] font-medium transition-colors ${
          active
            ? 'text-zinc-950 dark:text-[#F4F2EE]'
            : 'text-zinc-600 hover:bg-zinc-200/50 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/[0.04] dark:hover:text-zinc-200'
        }`}
      >
        {active ? (
          <motion.span
            layoutId={layoutScope}
            transition={{type: 'spring', stiffness: 460, damping: 36, mass: 0.8}}
            className="aftloz-accent-soft pointer-events-none absolute inset-0 rounded-lg border"
          />
        ) : null}

        <span className="relative z-10 flex items-center gap-2.5 truncate">
          <Icon
            className={`h-[15px] w-[15px] shrink-0 transition-colors ${
              active
                ? 'aftloz-accent-text'
                : 'text-zinc-400 group-hover:text-zinc-700 dark:text-zinc-500 dark:group-hover:text-zinc-300'
            }`}
            aria-hidden="true"
          />
          <span className="truncate">{label}</span>
        </span>

        <span className="relative z-10 flex shrink-0 items-center gap-1.5">
          {statusTag ? (
            <span className="rounded bg-[#B87A70]/18 px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider text-[#B87A70]">
              {statusTag}
            </span>
          ) : null}
          {typeof badge === 'number' && badge > 0 ? (
            <span
              className={`min-w-[18px] rounded-md px-1.5 py-0.5 text-center font-mono text-[10px] font-semibold tabular-nums ${
                badgeTone === 'danger'
                  ? 'bg-[#B87A70] text-[#0B0B0C]'
                  : badgeTone === 'accent'
                    ? 'aftloz-accent-bg'
                    : 'bg-zinc-200/75 text-zinc-600 dark:bg-white/[0.06] dark:text-zinc-400'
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
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-zinc-200/75 px-4 dark:border-white/[0.06]">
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
            className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/[0.06] dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      <nav aria-label="Primary navigation" className="flex-1 overflow-y-auto px-2.5 py-3.5">
        <div className="space-y-0.5">
          {renderNavItem({
            id: 'home',
            label: 'Home',
            icon: Home,
            isMobileDrawer,
          })}
        </div>

        <div className="mt-5">
          <p className="px-2.5 pb-1.5 font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-400 dark:text-zinc-500">
            Studio
          </p>
          <div className="space-y-0.5">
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
              id: 'messages',
              label: 'Messages',
              icon: MessageSquare,
              badge: unreadDmsCount,
              badgeTone: 'accent',
              isMobileDrawer,
            })}
            {renderNavItem({
              id: 'sirens',
              label: 'Siren Battles',
              icon: Megaphone,
              isMobileDrawer,
            })}
          </div>
        </div>

        <div className="my-4 border-t border-zinc-200/60 dark:border-white/[0.05]" />

        <div className="space-y-0.5">
          {renderNavItem({
            id: 'crews',
            label: 'Community Crew',
            icon: ShieldCheck,
            isMobileDrawer,
          })}
        </div>

        {isOwnerUser ? (
          <>
            <div className="my-4 border-t border-zinc-200/60 dark:border-white/[0.05]" />
            <div className="space-y-0.5">
              <p className="px-2.5 pb-1.5 font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-400 dark:text-zinc-500">
                Admin
              </p>
              <button
                type="button"
                onClick={() => handleChannelClick('owner')}
                className={`flex min-h-[36px] w-full items-center justify-between rounded-lg border px-2.5 text-[13px] font-medium transition-colors ${
                  activeChannel === 'owner'
                    ? 'border-[#C9B086]/30 bg-[#C9B086]/10 text-[#5C492E] dark:text-[#D6C3A3]'
                    : 'border-transparent text-zinc-600 hover:bg-zinc-200/50 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/[0.04] dark:hover:text-zinc-200'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Crown className="h-[15px] w-[15px] shrink-0 text-[#C9B086]" aria-hidden="true" />
                  <span className="truncate">Owner Hub</span>
                </span>
                {ownerPendingCount > 0 ? (
                  <span className="min-w-[18px] rounded-md bg-[#C9B086] px-1.5 py-0.5 text-center font-mono text-[10px] font-semibold tabular-nums text-[#0B0B0C]">
                    {ownerPendingCount > 99 ? '99+' : ownerPendingCount}
                  </span>
                ) : null}
              </button>
            </div>
          </>
        ) : null}
      </nav>

      {/* Muted Footer Links */}
      <div className="space-y-0.5 border-t border-zinc-200/60 px-2.5 py-2.5 dark:border-white/[0.05]">
        <button
          type="button"
          onClick={() => {
            onCloseMobileDrawer();
            onOpenSupportModal();
          }}
          className="flex min-h-[28px] w-full items-center gap-2 rounded-lg px-2.5 text-[11px] font-medium text-zinc-500 transition-colors hover:text-zinc-900 dark:text-zinc-500 dark:hover:text-zinc-300"
        >
          <Heart className="h-3 w-3 shrink-0 opacity-70" aria-hidden="true" />
          <span className="truncate">Support Aftloz</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onCloseMobileDrawer();
            onOpenSiteFeedback();
          }}
          className="flex min-h-[28px] w-full items-center gap-2 rounded-lg px-2.5 text-[11px] font-medium text-zinc-500 transition-colors hover:text-zinc-900 dark:text-zinc-500 dark:hover:text-zinc-300"
        >
          <MessageSquarePlus className="h-3 w-3 shrink-0 opacity-70" aria-hidden="true" />
          <span className="truncate">Suggest / Report</span>
        </button>

        {onOpenTerms ? (
          <button
            type="button"
            onClick={() => {
              onCloseMobileDrawer();
              onOpenTerms('terms');
            }}
            className="flex min-h-[28px] w-full items-center gap-2 rounded-lg px-2.5 text-[11px] font-medium text-zinc-500 transition-colors hover:text-zinc-900 dark:text-zinc-500 dark:hover:text-zinc-300"
          >
            <FileText className="h-3 w-3 shrink-0 opacity-70" aria-hidden="true" />
            <span className="truncate">Terms · Privacy · DMCA</span>
          </button>
        ) : null}
      </div>

      {/* Bottom user dock */}
      <div className="shrink-0 border-t border-zinc-200/60 bg-zinc-100/50 p-2.5 dark:border-white/[0.05] dark:bg-[var(--aftloz-bg)]/50">
        {user && profile ? (
          <div className="flex items-center justify-between gap-1.5">
            <button
              type="button"
              onClick={() => handleChannelClick('profile')}
              title={`Open @${profile.username ?? 'profile'}`}
              className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg p-1 text-left transition-colors hover:bg-zinc-200/60 dark:hover:bg-white/[0.05]"
            >
              <UserAvatar
                username={profile.username}
                avatarUrl={profile.avatar_url}
                size="sm"
                isOwner={isOwnerUser}
              />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1 truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  <span className={`truncate ${isOwnerUser ? 'aftloz-owner-rainbow font-bold' : ''}`}>
                    {displayName}
                  </span>
                  {isOwnerUser ? (
                    <Crown
                      className="h-3 w-3 shrink-0 text-[#C9B086]"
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

            <div className="flex shrink-0 items-center gap-0.5">
              <button
                type="button"
                onClick={() => handleChannelClick('settings')}
                aria-label="Open settings"
                className={`flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg transition-colors ${
                  activeChannel === 'settings'
                    ? 'aftloz-accent-soft border'
                    : 'text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/[0.06] dark:hover:text-zinc-100'
                }`}
              >
                <Settings className="h-[15px] w-[15px]" />
              </button>
              <button
                type="button"
                onClick={() => void onSignOut()}
                aria-label="Sign out"
                className="flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-[#B87A70]/15 hover:text-[#B87A70] dark:text-zinc-400"
              >
                <LogOut className="h-[15px] w-[15px]" />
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
              className="aftloz-accent-bg flex min-h-[36px] flex-1 items-center justify-center gap-2 rounded-lg px-3 text-xs font-semibold transition-opacity hover:opacity-90"
            >
              <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sign In</span>
            </button>

            <button
              type="button"
              onClick={() => handleChannelClick('settings')}
              aria-label="Open settings"
              className={`flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-lg border transition-colors ${
                activeChannel === 'settings'
                  ? 'aftloz-accent-soft'
                  : 'border-zinc-200/80 bg-white text-zinc-600 hover:bg-zinc-100 dark:border-white/[0.07] dark:bg-[var(--aftloz-surface)] dark:text-zinc-400 dark:hover:bg-white/[0.05] dark:hover:text-zinc-200'
              }`}
            >
              <Settings className="h-[15px] w-[15px]" />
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
        className={`hidden shrink-0 flex-col overflow-hidden border-r border-zinc-200/70 bg-zinc-50/90 transition-[width] duration-200 ease-out md:sticky md:top-14 md:flex md:h-[calc(100dvh-3.5rem)] dark:border-white/[0.06] dark:bg-[var(--aftloz-rail)] ${
          desktopPanelOpen ? 'w-[220px]' : 'w-[68px]'
        }`}
      >
        {desktopPanelOpen ? (
          <div className="h-full w-[220px]">{renderChannelPanelContent(false)}</div>
        ) : (
          <div className="flex h-full w-[68px] flex-col items-center py-3">
            <nav aria-label="Compact navigation" className="flex flex-1 flex-col items-center gap-1.5">
              {(
                [
                  {id: 'home', label: 'Home', icon: Home},
                  {id: 'demos', label: 'Live Feed', icon: Music2, badge: totalDemosCount},
                  {
                    id: 'trades',
                    label: 'Trades',
                    icon: ArrowLeftRight,
                    badge: incomingTradesCount,
                    dot: ongoingDisputesCount > 0,
                  },
                  {id: 'messages', label: 'Messages', icon: MessageSquare, badge: unreadDmsCount},
                  {id: 'sirens', label: 'Siren Battles', icon: Megaphone},
                  {id: 'crews', label: 'Community Crew', icon: ShieldCheck},
                  ...(isOwnerUser
                    ? [
                        {
                          id: 'owner' as const,
                          label: 'Owner Hub',
                          icon: Crown,
                          badge: ownerPendingCount,
                          isGold: true,
                        },
                      ]
                    : []),
                ] as Array<{
                  id: SidebarChannel;
                  label: string;
                  icon: typeof Home;
                  badge?: number;
                  dot?: boolean;
                  isGold?: boolean;
                }>
              ).map((item) => {
                const active = activeChannel === item.id;
                const Icon = item.icon;
                const hasBadge = typeof item.badge === 'number' && item.badge > 0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    title={item.label}
                    aria-label={item.label}
                    onClick={() => handleChannelClick(item.id)}
                    className={`group relative flex h-11 w-11 items-center justify-center rounded-xl transition-colors ${
                      active
                        ? 'aftloz-accent-soft border'
                        : 'text-zinc-500 hover:bg-zinc-200/60 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/[0.06] dark:hover:text-white'
                    }`}
                  >
                    <Icon
                      className={`h-[18px] w-[18px] ${
                        item.isGold
                          ? 'text-[#E5B44C]'
                          : active
                            ? 'aftloz-accent-text'
                            : ''
                      }`}
                      aria-hidden="true"
                    />
                    {hasBadge ? (
                      <span
                        className={`absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 font-mono text-[9px] font-bold tabular-nums ${
                          item.isGold
                            ? 'bg-[#E5B44C] text-[#0B0C0E]'
                            : item.id === 'demos'
                              ? 'bg-zinc-700 text-zinc-100'
                              : 'aftloz-accent-bg'
                        }`}
                      >
                        {item.badge! > 99 ? '99+' : item.badge}
                      </span>
                    ) : item.dot ? (
                      <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[#D16F64]" />
                    ) : null}
                  </button>
                );
              })}
            </nav>

            <div className="flex flex-col items-center gap-1.5 border-t border-zinc-200/60 pt-3 dark:border-white/[0.06]">
              <button
                type="button"
                title="Settings"
                aria-label="Open settings"
                onClick={() => handleChannelClick('settings')}
                className={`flex h-10 w-10 items-center justify-center rounded-xl transition-colors ${
                  activeChannel === 'settings'
                    ? 'aftloz-accent-soft border'
                    : 'text-zinc-500 hover:bg-zinc-200/60 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/[0.06] dark:hover:text-white'
                }`}
              >
                <Settings className="h-[17px] w-[17px]" aria-hidden="true" />
              </button>

              {user && profile ? (
                <button
                  type="button"
                  title={displayName}
                  aria-label={`Open @${profile.username ?? 'profile'}`}
                  onClick={() => handleChannelClick('profile')}
                  className="rounded-full p-0.5 transition-opacity hover:opacity-85"
                >
                  <UserAvatar
                    username={profile.username}
                    avatarUrl={profile.avatar_url}
                    size="sm"
                    isOwner={isOwnerUser}
                  />
                </button>
              ) : (
                <button
                  type="button"
                  title="Sign In"
                  aria-label="Sign in"
                  onClick={() => onOpenSignIn()}
                  className="aftloz-accent-bg flex h-10 w-10 items-center justify-center rounded-xl hover:brightness-110"
                >
                  <LogIn className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        )}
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
              transition={{duration: 0.18}}
              onClick={onCloseMobileDrawer}
              className="fixed inset-0 bg-black/60 backdrop-blur-[2px]"
            />
            <motion.aside
              initial={{x: '-100%'}}
              animate={{x: 0}}
              exit={{x: '-100%'}}
              transition={{type: 'spring', stiffness: 420, damping: 38}}
              className="relative z-10 flex h-full w-[264px] max-w-[84vw] flex-col border-r border-zinc-200/75 bg-zinc-50 shadow-2xl dark:border-white/[0.07] dark:bg-[var(--aftloz-rail)]"
            >
              {renderChannelPanelContent(true)}
            </motion.aside>
          </div>
        ) : null}
      </AnimatePresence>
    </>
  );
}
