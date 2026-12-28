import type {User} from '@supabase/supabase-js';
import {
  ArrowLeftRight,
  Crown,
  FileText,
  Heart,
  HelpCircle,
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
import {useEffect, useRef, useState} from 'react';
import type {AppRoute} from '../../lib/routing';
import type {AuthProviderType, Profile} from '../../types/database';
import {AftlozLogo} from './AftlozLogo';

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

function formatBadgeCount(n: number): string {
  return n > 99 ? '99+' : String(n);
}

export function DiscordSidebar({
  user,
  profile,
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
  const [helpOpen, setHelpOpen] = useState(false);
  const helpRef = useRef<HTMLDivElement | null>(null);
  const railHelpRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!helpOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        helpRef.current?.contains(target) ||
        railHelpRef.current?.contains(target)
      ) {
        return;
      }
      setHelpOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setHelpOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [helpOpen]);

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
    setHelpOpen(false);
    onSelectChannel(channel);
    onCloseMobileDrawer();
  };

  const isOwnerUser = profile?.is_owner === true;

  // Single canonical 1:1 nav definition shared by expanded, collapsed rail, and mobile drawer
  const navItems: Array<{
    id: SidebarChannel;
    label: string;
    icon: typeof Home;
    section: 'top' | 'studio' | 'community' | 'admin';
    badge?: number;
    badgeTone?: 'accent' | 'danger' | 'muted' | 'gold';
    statusTag?: string;
    dot?: boolean;
  }> = [
    {id: 'home', label: 'Home', icon: Home, section: 'top'},
    {
      id: 'demos',
      label: 'Live Feed',
      icon: Music2,
      section: 'studio',
      badge: totalDemosCount,
      badgeTone: 'muted',
    },
    {
      id: 'trades',
      label: 'Trades',
      icon: ArrowLeftRight,
      section: 'studio',
      badge: incomingTradesCount,
      badgeTone: 'accent',
      statusTag: ongoingDisputesCount > 0 ? 'Dispute' : undefined,
      dot: ongoingDisputesCount > 0,
    },
    {
      id: 'messages',
      label: 'Messages',
      icon: MessageSquare,
      section: 'studio',
      badge: unreadDmsCount,
      badgeTone: 'accent',
    },
    {id: 'sirens', label: 'Siren Battles', icon: Megaphone, section: 'studio'},
    {id: 'crews', label: 'Community Crew', icon: ShieldCheck, section: 'community'},
    ...(isOwnerUser
      ? [
          {
            id: 'owner' as const,
            label: 'Owner Hub',
            icon: Crown,
            section: 'admin' as const,
            badge: ownerPendingCount,
            badgeTone: 'gold' as const,
          },
        ]
      : []),
  ];

  const renderHelpMenuContent = () => (
    <div className="space-y-0.5 p-1.5" role="menu">
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          setHelpOpen(false);
          onCloseMobileDrawer();
          onOpenSupportModal();
        }}
        className="flex min-h-[34px] w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-200 dark:hover:bg-white/[0.08] dark:hover:text-white"
      >
        <Heart className="h-3.5 w-3.5 shrink-0 text-[#EAB64A]" aria-hidden="true" />
        <span className="truncate">Support Aftloz</span>
      </button>

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          setHelpOpen(false);
          onCloseMobileDrawer();
          onOpenSiteFeedback();
        }}
        className="flex min-h-[34px] w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-200 dark:hover:bg-white/[0.08] dark:hover:text-white"
      >
        <MessageSquarePlus className="h-3.5 w-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
        <span className="truncate">Suggest / Report</span>
      </button>

      {onOpenTerms ? (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            setHelpOpen(false);
            onCloseMobileDrawer();
            onOpenTerms('terms');
          }}
          className="flex min-h-[34px] w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-200 dark:hover:bg-white/[0.08] dark:hover:text-white"
        >
          <FileText className="h-3.5 w-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
          <span className="truncate">Terms · Privacy · DMCA</span>
        </button>
      ) : null}
    </div>
  );

  const renderNavItem = (item: (typeof navItems)[number], isMobileDrawer: boolean) => {
    const active = activeChannel === item.id;
    const Icon = item.icon;
    const layoutScope = isMobileDrawer ? 'sidebar-pill-mobile' : 'sidebar-pill-desktop';
    const isGold = item.badgeTone === 'gold';

    return (
      <button
        key={item.id}
        type="button"
        aria-current={active ? 'page' : undefined}
        onClick={() => handleChannelClick(item.id)}
        className={`group relative flex min-h-[36px] w-full items-center justify-between gap-2 rounded-lg px-2.5 text-[13px] font-medium transition-colors ${
          active
            ? isGold
              ? 'border border-[#EAB64A]/35 bg-[#EAB64A]/12 text-[#8E6514] dark:text-[#F5CC70]'
              : 'text-zinc-950 dark:text-white'
            : 'text-zinc-600 hover:bg-zinc-200/60 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/[0.06] dark:hover:text-zinc-100'
        }`}
      >
        {active && !isGold ? (
          <motion.span
            layoutId={layoutScope}
            transition={{type: 'spring', stiffness: 460, damping: 36, mass: 0.8}}
            className="aftloz-accent-soft pointer-events-none absolute inset-0 rounded-lg border"
          />
        ) : null}

        <span className="relative z-10 flex min-w-0 items-center gap-2.5">
          <Icon
            className={`h-[15px] w-[15px] shrink-0 transition-colors ${
              isGold
                ? 'text-[#EAB64A]'
                : active
                  ? 'aftloz-accent-text'
                  : 'text-zinc-400 group-hover:text-zinc-700 dark:text-zinc-500 dark:group-hover:text-zinc-200'
            }`}
            aria-hidden="true"
          />
          <span className="truncate">{item.label}</span>
        </span>

        <span className="relative z-10 flex shrink-0 items-center gap-1.5">
          {item.statusTag ? (
            <span className="rounded bg-[#E07264]/20 px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider text-[#E07264]">
              {item.statusTag}
            </span>
          ) : null}
          {typeof item.badge === 'number' && item.badge > 0 ? (
            <span
              className={`min-w-[18px] rounded-md px-1.5 py-0.5 text-center font-mono text-[10px] font-semibold tabular-nums ${
                isGold
                  ? 'bg-[#EAB64A] text-[#0C0D10]'
                  : item.badgeTone === 'accent'
                    ? 'aftloz-accent-bg'
                    : 'bg-zinc-200/80 text-zinc-700 dark:bg-white/[0.08] dark:text-zinc-300'
              }`}
            >
              {formatBadgeCount(item.badge)}
            </span>
          ) : null}
        </span>
      </button>
    );
  };

  const renderChannelPanelContent = (isMobileDrawer: boolean) => {
    const topItems = navItems.filter((i) => i.section === 'top');
    const studioItems = navItems.filter((i) => i.section === 'studio');
    const communityItems = navItems.filter((i) => i.section === 'community');
    const adminItems = navItems.filter((i) => i.section === 'admin');

    return (
      <div className="flex h-full flex-col">
        {isMobileDrawer ? (
          <div className="flex h-14 shrink-0 items-center justify-between border-b border-zinc-200/75 px-4 dark:border-white/[0.07]">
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
              className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/[0.08] dark:hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : null}

        <nav aria-label="Primary navigation" className="flex-1 overflow-y-auto px-2.5 py-3.5">
          <div className="space-y-0.5">
            {topItems.map((item) => renderNavItem(item, isMobileDrawer))}
          </div>

          <div className="mt-5">
            <p className="px-2.5 pb-1.5 font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-400 dark:text-zinc-500">
              Studio
            </p>
            <div className="space-y-0.5">
              {studioItems.map((item) => renderNavItem(item, isMobileDrawer))}
            </div>
          </div>

          <div className="my-4 border-t border-zinc-200/60 dark:border-white/[0.06]" />

          <div className="space-y-0.5">
            {communityItems.map((item) => renderNavItem(item, isMobileDrawer))}
          </div>

          {adminItems.length > 0 ? (
            <>
              <div className="my-4 border-t border-zinc-200/60 dark:border-white/[0.06]" />
              <div className="space-y-0.5">
                <p className="px-2.5 pb-1.5 font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-400 dark:text-zinc-500">
                  Admin
                </p>
                {adminItems.map((item) => renderNavItem(item, isMobileDrawer))}
              </div>
            </>
          ) : null}
        </nav>

        {/* Compact Footer: Help & Legal Popover + Settings + Sign Out/In (no duplicate profile avatar) */}
        <div className="shrink-0 space-y-1 border-t border-zinc-200/60 bg-zinc-100/50 p-2.5 dark:border-white/[0.06] dark:bg-[var(--aftloz-bg)]/50">
          <div ref={isMobileDrawer ? undefined : helpRef} className="relative">
            <button
              type="button"
              aria-expanded={helpOpen}
              aria-haspopup="menu"
              onClick={() => setHelpOpen((prev) => !prev)}
              className="flex min-h-[34px] w-full min-w-0 items-center gap-2.5 rounded-lg px-2.5 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-200/60 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/[0.06] dark:hover:text-zinc-100"
            >
              <HelpCircle className="h-[15px] w-[15px] shrink-0 text-zinc-400" aria-hidden="true" />
              <span className="min-w-0 truncate">Help &amp; Legal</span>
            </button>

            <AnimatePresence>
              {helpOpen ? (
                <motion.div
                  initial={{opacity: 0, y: 6, scale: 0.97}}
                  animate={{opacity: 1, y: 0, scale: 1}}
                  exit={{opacity: 0, y: 4, scale: 0.97}}
                  transition={{duration: 0.14}}
                  className="pointer-events-auto absolute bottom-full left-0 z-[80] mb-1.5 w-full min-w-[196px] overflow-hidden rounded-xl border border-zinc-200/80 bg-white shadow-2xl dark:border-white/[0.12] dark:bg-[#14171F]"
                >
                  {renderHelpMenuContent()}
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>

          <button
            type="button"
            aria-current={activeChannel === 'settings' ? 'page' : undefined}
            onClick={() => handleChannelClick('settings')}
            className={`flex min-h-[34px] w-full min-w-0 items-center gap-2.5 rounded-lg px-2.5 text-xs font-medium transition-colors ${
              activeChannel === 'settings'
                ? 'aftloz-accent-soft border'
                : 'text-zinc-600 hover:bg-zinc-200/60 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/[0.06] dark:hover:text-zinc-100'
            }`}
          >
            <Settings className="h-[15px] w-[15px] shrink-0" aria-hidden="true" />
            <span className="min-w-0 truncate">Settings</span>
          </button>

          {user && profile ? (
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="flex min-h-[34px] w-full min-w-0 items-center gap-2.5 rounded-lg px-2.5 text-xs font-medium text-zinc-600 transition-colors hover:bg-[#E07264]/15 hover:text-[#E07264] dark:text-zinc-400"
            >
              <LogOut className="h-[15px] w-[15px] shrink-0" aria-hidden="true" />
              <span className="min-w-0 truncate">Sign Out</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                onCloseMobileDrawer();
                onOpenSignIn();
              }}
              className="aftloz-accent-bg flex min-h-[36px] w-full items-center justify-center gap-2 rounded-lg px-3 text-xs font-bold transition-all hover:brightness-105"
            >
              <LogIn className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">Sign In</span>
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      <aside
        aria-label="AFTLOZ navigation"
        className={`relative z-40 hidden shrink-0 flex-col overflow-visible border-r border-zinc-200/70 bg-zinc-50/95 transition-[width] duration-200 ease-out md:sticky md:top-14 md:flex md:h-[calc(100dvh-3.5rem)] dark:border-white/[0.07] dark:bg-[var(--aftloz-rail)] ${
          desktopPanelOpen ? 'w-[220px]' : 'w-[68px]'
        }`}
      >
        {desktopPanelOpen ? (
          <div className="h-full w-[220px]">{renderChannelPanelContent(false)}</div>
        ) : (
          <div className="flex h-full w-[68px] flex-col items-center py-3">
            <nav aria-label="Compact navigation" className="flex flex-1 flex-col items-center gap-1.5">
              {navItems.map((item) => {
                const active = activeChannel === item.id;
                const Icon = item.icon;
                const isGold = item.badgeTone === 'gold';
                const hasBadge = typeof item.badge === 'number' && item.badge > 0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    title={item.label}
                    aria-label={item.label}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => handleChannelClick(item.id)}
                    className={`group relative flex h-11 w-11 items-center justify-center rounded-xl transition-colors ${
                      active
                        ? isGold
                          ? 'border border-[#EAB64A]/40 bg-[#EAB64A]/15'
                          : 'aftloz-accent-soft border'
                        : 'text-zinc-500 hover:bg-zinc-200/60 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/[0.07] dark:hover:text-white'
                    }`}
                  >
                    <Icon
                      className={`h-[18px] w-[18px] ${
                        isGold
                          ? 'text-[#EAB64A]'
                          : active
                            ? 'aftloz-accent-text'
                            : ''
                      }`}
                      aria-hidden="true"
                    />
                    {hasBadge ? (
                      <span
                        className={`absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 font-mono text-[9px] font-bold tabular-nums ${
                          isGold
                            ? 'bg-[#EAB64A] text-[#0C0D10]'
                            : item.badgeTone === 'muted'
                              ? 'bg-zinc-700 text-zinc-100'
                              : 'aftloz-accent-bg'
                        }`}
                      >
                        {formatBadgeCount(item.badge!)}
                      </span>
                    ) : item.dot ? (
                      <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[#E07264]" />
                    ) : null}
                  </button>
                );
              })}
            </nav>

            <div className="flex flex-col items-center gap-1.5 border-t border-zinc-200/60 pt-3 dark:border-white/[0.07]">
              <div ref={railHelpRef} className="relative">
                <button
                  type="button"
                  title="Help & Legal"
                  aria-label="Help and Legal"
                  aria-expanded={helpOpen}
                  aria-haspopup="menu"
                  onClick={() => setHelpOpen((prev) => !prev)}
                  className="flex h-10 w-10 items-center justify-center rounded-xl text-zinc-500 transition-colors hover:bg-zinc-200/60 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/[0.07] dark:hover:text-white"
                >
                  <HelpCircle className="h-[17px] w-[17px]" aria-hidden="true" />
                </button>

                <AnimatePresence>
                  {helpOpen ? (
                    <motion.div
                      initial={{opacity: 0, x: -6, scale: 0.97}}
                      animate={{opacity: 1, x: 0, scale: 1}}
                      exit={{opacity: 0, x: -4, scale: 0.97}}
                      transition={{duration: 0.14}}
                      className="pointer-events-auto absolute bottom-0 left-full z-[80] ml-1.5 w-52 overflow-hidden rounded-xl border border-zinc-200/80 bg-white shadow-2xl dark:border-white/[0.12] dark:bg-[#14171F]"
                    >
                      {renderHelpMenuContent()}
                    </motion.div>
                  ) : null}
                </AnimatePresence>
              </div>

              <button
                type="button"
                title="Settings"
                aria-label="Open settings"
                aria-current={activeChannel === 'settings' ? 'page' : undefined}
                onClick={() => handleChannelClick('settings')}
                className={`flex h-10 w-10 items-center justify-center rounded-xl transition-colors ${
                  activeChannel === 'settings'
                    ? 'aftloz-accent-soft border'
                    : 'text-zinc-500 hover:bg-zinc-200/60 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/[0.07] dark:hover:text-white'
                }`}
              >
                <Settings className="h-[17px] w-[17px]" aria-hidden="true" />
              </button>

              {user && profile ? (
                <button
                  type="button"
                  title="Sign Out"
                  aria-label="Sign out"
                  onClick={() => void onSignOut()}
                  className="flex h-10 w-10 items-center justify-center rounded-xl text-zinc-500 transition-colors hover:bg-[#E07264]/15 hover:text-[#E07264] dark:text-zinc-400"
                >
                  <LogOut className="h-[17px] w-[17px]" aria-hidden="true" />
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
              className="relative z-10 flex h-full w-[264px] max-w-[84vw] flex-col border-r border-zinc-200/75 bg-zinc-50 shadow-2xl dark:border-white/[0.08] dark:bg-[var(--aftloz-rail)]"
            >
              {renderChannelPanelContent(true)}
            </motion.aside>
          </div>
        ) : null}
      </AnimatePresence>
    </>
  );
}
