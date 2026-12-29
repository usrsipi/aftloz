import {Crown, MessageSquare, Users, X} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import {useEffect, useMemo, useState} from 'react';
import {useProfilePopover} from '../../context/ProfilePopoverContext';
import {getDisplayName, getHandleTag, hasDistinctDisplayName} from '../../lib/profileDisplay';
import {calculateMemberPoints, getRankInfo} from '../../lib/ranks';
import {isProfileSuspended, isProfileTimedOut} from '../../services/authService';
import {buildMemberKey} from '../../services/memberService';
import type {AuthProviderType, MemberProfile, Profile} from '../../types/database';
import {LobbyChatPanel} from '../community/LobbyChatPanel';
import {OgFoundingBadge} from '../og/OgFoundingBadge';
import {CountryFlag} from '../profile/CountryFlag';
import {ProviderBadge} from './ProviderBadge';
import {UserAvatar} from './UserAvatar';

interface MemberListSidebarProps {
  members: MemberProfile[];
  onlineKeys: Set<string>;
  desktopOpen: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  isSignedIn: boolean;
  userId: string | null;
  provider: AuthProviderType | null;
  profile: Profile | null;
  isTimedOut?: boolean;
  onOpenSignIn: (reason?: string) => void;
  onNavigateToProfile: (username: string) => void;
  onTabChange?: (tab: 'members' | 'chat') => void;
}

export function MemberListSidebar({
  members,
  onlineKeys,
  desktopOpen,
  mobileOpen,
  onCloseMobile,
  isSignedIn,
  userId,
  provider,
  profile,
  isTimedOut = false,
  onOpenSignIn,
  onNavigateToProfile,
  onTabChange,
}: MemberListSidebarProps) {
  const popover = useProfilePopover();
  const [rightTab, setRightTab] = useState<'members' | 'chat'>('members');
  const isOpen = desktopOpen || mobileOpen;

  useEffect(() => {
    onTabChange?.(rightTab);
  }, [rightTab, onTabChange]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobile();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onCloseMobile]);

  const {onlineMembers, offlineMembers} = useMemo(() => {
    const online: MemberProfile[] = [];
    const offline: MemberProfile[] = [];

    const sorted = [...members].sort((a, b) => {
      if (Boolean(a.is_owner) !== Boolean(b.is_owner)) {
        return a.is_owner ? -1 : 1;
      }
      return (a.username ?? '').localeCompare(b.username ?? '');
    });

    for (const m of sorted) {
      const key = buildMemberKey(m.id, m.provider);
      if (onlineKeys.has(key)) online.push(m);
      else offline.push(m);
    }

    return {
      onlineMembers: online,
      offlineMembers: offline,
    };
  }, [members, onlineKeys]);

  const renderMemberRow = (m: MemberProfile, isOnline: boolean) => {
    const isVip = m.is_owner === true;
    const suspended = popover?.isCurrentUserOwner && isProfileSuspended(m).suspended;
    const timedOut = popover?.isCurrentUserOwner && isProfileTimedOut(m).timedOut;
    const rank = getRankInfo(
      calculateMemberPoints({
        tradeWinsCount: m.successful_trades_count ?? 0,
        streakDays: m.streak_days ?? 0,
      }),
    );

    return (
      <button
        key={buildMemberKey(m.id, m.provider)}
        type="button"
        onClick={() => {
          onCloseMobile();
          popover?.openPopover(m, null);
        }}
        className={`group flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--aftloz-accent)] ${
          isOnline
            ? 'hover:bg-zinc-200/60 dark:hover:bg-white/[0.045]'
            : 'opacity-70 hover:bg-zinc-200/45 hover:opacity-100 dark:hover:bg-white/[0.035]'
        }`}
      >
        <div className="relative shrink-0">
          <UserAvatar
            username={m.username}
            avatarUrl={m.avatar_url}
            size="sm"
            isOwner={isVip}
            rankRingClass={rank.ringClass}
          />
          <span
            aria-label={isOnline ? 'Online' : 'Offline'}
            className={`absolute -bottom-1 -right-1 h-3 w-3 rounded-full border-2 border-zinc-50 dark:border-[var(--aftloz-rail)] ${
              isOnline ? 'bg-[#34C782]' : 'bg-zinc-500'
            }`}
          />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1">
            <span
              className={`truncate text-xs font-semibold ${
                isVip
                  ? 'aftloz-owner-rainbow font-bold'
                  : 'text-zinc-800 dark:text-zinc-100'
              }`}
            >
              {getDisplayName(m)}
            </span>
            <CountryFlag code={m.country_code} size="xs" />
            {m.crew?.crew_tag ? (
              <span
                title={`Crew: ${m.crew.crew_name}`}
                className="shrink-0 rounded border border-zinc-200/80 bg-zinc-100 px-1 py-0.5 font-mono text-[9px] font-bold tracking-wider text-zinc-600 dark:border-white/[0.1] dark:bg-white/[0.05] dark:text-zinc-300"
              >
                [{m.crew.crew_tag}]
              </span>
            ) : null}
            {isVip ? (
              <Crown
                className="h-3 w-3 shrink-0 text-[#F0BA4A]"
                aria-label="Owner"
              />
            ) : null}
            <OgFoundingBadge ogNumber={m.og_number} />
            {suspended ? (
              <span className="shrink-0 rounded bg-[#E07264]/20 px-1 py-0.5 font-mono text-[9px] font-semibold text-[#E07264]">
                BAN
              </span>
            ) : timedOut ? (
              <span className="shrink-0 rounded bg-[#F0BA4A]/20 px-1 py-0.5 font-mono text-[9px] font-semibold text-[#F0BA4A]">
                MUTE
              </span>
            ) : null}
            <ProviderBadge provider={m.provider} compact className="ml-auto shrink-0" />
          </div>
          {isVip ? (
            <span className="block truncate font-mono text-[10px] font-medium tracking-wide text-[#F0BA4A]/90">
              {hasDistinctDisplayName(m) && getHandleTag(m)
                ? `${getHandleTag(m)?.toLowerCase()} · OWNER`
                : 'OWNER'}
            </span>
          ) : m.crew?.crew_name ? (
            <span className="block truncate text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
              {m.crew.crew_name}
            </span>
          ) : hasDistinctDisplayName(m) && getHandleTag(m) ? (
            <span className="block truncate font-mono text-[10px] text-zinc-500 dark:text-zinc-400">
              {getHandleTag(m)?.toLowerCase()}
            </span>
          ) : m.bio ? (
            <span className="block truncate text-[10px] text-zinc-500 dark:text-zinc-400">
              {m.bio}
            </span>
          ) : null}
        </div>
      </button>
    );
  };

  return (
    <AnimatePresence>
      {isOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Community members and lobby chat"
          className="fixed inset-0 z-50 flex justify-end"
        >
          {/* Dimmed backdrop — drawer floats OVER workspace with ZERO feed squish */}
          <motion.div
            initial={{opacity: 0}}
            animate={{opacity: 1}}
            exit={{opacity: 0}}
            transition={{duration: 0.18}}
            onClick={onCloseMobile}
            className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
          />

          <motion.aside
            initial={{x: '100%'}}
            animate={{x: 0}}
            exit={{x: '100%'}}
            transition={{type: 'spring', stiffness: 420, damping: 38, mass: 0.85}}
            className="relative z-10 ml-auto flex h-full w-[312px] max-w-[90vw] flex-col border-l border-zinc-200/75 bg-zinc-50 shadow-2xl dark:border-white/[0.07] dark:bg-[var(--aftloz-rail)]"
          >
            <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-zinc-200/70 px-3.5 dark:border-white/[0.06]">
              <div
                role="tablist"
                aria-label="Community drawer views"
                className="inline-flex flex-1 items-center rounded-lg bg-zinc-200/60 p-0.5 dark:bg-white/[0.04]"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={rightTab === 'members'}
                  onClick={() => setRightTab('members')}
                  className={`relative flex min-h-[30px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2 text-[11px] font-semibold transition-colors ${
                    rightTab === 'members'
                      ? 'text-zinc-900 dark:text-[#F4F2EE]'
                      : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                  }`}
                >
                  {rightTab === 'members' ? (
                    <motion.span
                      layoutId="right-drawer-tab"
                      transition={{type: 'spring', stiffness: 460, damping: 36}}
                      className="pointer-events-none absolute inset-0 rounded-md bg-white shadow-sm dark:bg-[var(--aftloz-surface)]"
                    />
                  ) : null}
                  <Users className="relative z-10 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="relative z-10">Members</span>
                  <span className="relative z-10 font-mono text-[10px] tabular-nums opacity-65">
                    {members.length}
                  </span>
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={rightTab === 'chat'}
                  onClick={() => setRightTab('chat')}
                  className={`relative flex min-h-[30px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2 text-[11px] font-semibold transition-colors ${
                    rightTab === 'chat'
                      ? 'text-zinc-900 dark:text-[#F4F2EE]'
                      : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                  }`}
                >
                  {rightTab === 'chat' ? (
                    <motion.span
                      layoutId="right-drawer-tab"
                      transition={{type: 'spring', stiffness: 460, damping: 36}}
                      className="pointer-events-none absolute inset-0 rounded-md bg-white shadow-sm dark:bg-[var(--aftloz-surface)]"
                    />
                  ) : null}
                  <MessageSquare className="relative z-10 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="relative z-10">Lobby</span>
                </button>
              </div>

              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close panel"
                className="flex min-h-[32px] min-w-[32px] shrink-0 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/[0.06] dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {rightTab === 'members' ? (
              <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-3 py-4">
                <div>
                  <p className="flex items-center gap-1.5 px-2 font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-[#5F7C6A] dark:text-[#8BA695]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#8BA695]" />
                    <span>Online — {onlineMembers.length}</span>
                  </p>
                  {onlineMembers.length === 0 ? (
                    <p className="mt-2 px-2 text-[11px] text-zinc-400 dark:text-zinc-500">
                      No active members online
                    </p>
                  ) : (
                    <div className="mt-1.5 space-y-0.5">
                      {onlineMembers.map((m) => renderMemberRow(m, true))}
                    </div>
                  )}
                </div>

                <div>
                  <p className="px-2 font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-500 dark:text-zinc-500">
                    Offline — {offlineMembers.length}
                  </p>
                  {offlineMembers.length === 0 ? (
                    <p className="mt-2 px-2 text-[11px] text-zinc-400 dark:text-zinc-500">
                      All members online
                    </p>
                  ) : (
                    <div className="mt-1.5 space-y-0.5">
                      {offlineMembers.map((m) => renderMemberRow(m, false))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="min-h-0 flex-1">
                <LobbyChatPanel
                  isSignedIn={isSignedIn}
                  userId={userId}
                  provider={provider}
                  profile={profile}
                  isTimedOut={isTimedOut}
                  variant="sidebar"
                  onOpenSignIn={onOpenSignIn}
                  onNavigateToProfile={(username) => {
                    onCloseMobile();
                    onNavigateToProfile(username);
                  }}
                />
              </div>
            )}
          </motion.aside>
        </div>
      ) : null}
    </AnimatePresence>
  );
}
