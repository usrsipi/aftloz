import {Crown, MessageSquare, Sparkles, Users, X} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import {useEffect, useMemo, useState} from 'react';
import {useProfilePopover} from '../../context/ProfilePopoverContext';
import {formatRelativeTime} from '../../lib/formatters';
import {getDisplayName, getHandleTag, hasDistinctDisplayName} from '../../lib/profileDisplay';
import {calculateMemberPoints, getRankInfo} from '../../lib/ranks';
import {isProfileSuspended, isProfileTimedOut} from '../../services/authService';
import {buildMemberKey} from '../../services/memberService';
import type {AuthProviderType, MemberProfile, Profile} from '../../types/database';
import {LobbyChatPanel} from '../community/LobbyChatPanel';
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
}: MemberListSidebarProps) {
  const popover = useProfilePopover();
  const [rightTab, setRightTab] = useState<'members' | 'chat'>('members');

  const {onlineMembers, offlineMembers, recentlyJoinedMembers} = useMemo(() => {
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

    const recent = [...members]
      .filter((m) => Boolean(m.username))
      .sort(
        (a, b) =>
          new Date(b.created_at ?? 0).getTime() - new Date(a.created_at ?? 0).getTime(),
      )
      .slice(0, 4);

    return {
      onlineMembers: online,
      offlineMembers: offline,
      recentlyJoinedMembers: recent,
    };
  }, [members, onlineKeys]);

  const renderMemberRow = (
    m: MemberProfile,
    isOnline: boolean,
    closeOnSelect: boolean,
  ) => {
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
        onClick={(e) => {
          if (closeOnSelect) onCloseMobile();
          popover?.openPopover(m, closeOnSelect ? null : e.currentTarget);
        }}
        className={`group flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-all duration-150 ${
          isOnline
            ? 'hover:bg-zinc-200/70 dark:hover:bg-white/[0.05]'
            : 'opacity-70 hover:bg-zinc-200/50 hover:opacity-100 dark:hover:bg-white/[0.04]'
        }`}
      >
        <div className="relative shrink-0 transition-transform duration-150 group-hover:scale-105">
          <UserAvatar
            username={m.username}
            avatarUrl={m.avatar_url}
            size="sm"
            isOwner={isVip}
            rankRingClass={rank.ringClass}
          />
          <span
            aria-label={isOnline ? 'Online' : 'Offline'}
            className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-zinc-50 dark:border-[var(--aftloz-surface)] ${
              isOnline ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]' : 'bg-zinc-500'
            }`}
          />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1">
            <span
              className={`truncate text-xs font-bold ${
                isVip
                  ? 'aftloz-owner-rainbow font-extrabold'
                  : 'text-zinc-800 dark:text-zinc-200'
              }`}
            >
              {getDisplayName(m)}
            </span>
            {isVip ? (
              <Crown
                className="h-3 w-3 shrink-0 text-amber-400 drop-shadow-[0_0_6px_rgba(245,158,11,0.75)]"
                aria-label="Owner"
              />
            ) : null}
            {suspended ? (
              <span className="rounded bg-[#FF4D5A]/20 px-1 py-0.5 text-[9px] font-extrabold text-[#FF4D5A]">
                BAN
              </span>
            ) : timedOut ? (
              <span className="rounded bg-amber-500/20 px-1 py-0.5 text-[9px] font-extrabold text-amber-500">
                MUTE
              </span>
            ) : null}
            <ProviderBadge provider={m.provider} compact className="ml-auto" />
          </div>
          {isVip ? (
            <span className="aftloz-owner-rainbow block truncate text-[10px] font-extrabold uppercase tracking-wider">
              {hasDistinctDisplayName(m) && getHandleTag(m)
                ? `${getHandleTag(m)} · Owner`
                : 'Owner'}
            </span>
          ) : m.crew?.crew_name ? (
            <span className="aftloz-accent-text block truncate text-[10px] font-medium">
              {m.crew.crew_name}
            </span>
          ) : hasDistinctDisplayName(m) && getHandleTag(m) ? (
            <span className="block truncate font-mono text-[10px] text-zinc-500 dark:text-zinc-400">
              {getHandleTag(m)}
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

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobile();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen, onCloseMobile]);

  const renderPanelContent = (isMobileDrawer: boolean) => {
    const tabLayoutId = isMobileDrawer ? 'right-drawer-tab-mobile' : 'right-drawer-tab-desktop';
    return (
      <div className="flex h-full min-h-0 flex-col">
        <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-zinc-200/70 px-3 dark:border-white/[0.06]">
          <div
            role="tablist"
            aria-label="Community drawer views"
            className="inline-flex flex-1 items-center rounded-xl bg-zinc-200/60 p-0.5 dark:bg-[var(--aftloz-bg)]/80"
          >
            <button
              type="button"
              role="tab"
              aria-selected={rightTab === 'members'}
              onClick={() => setRightTab('members')}
              className={`relative flex min-h-[30px] flex-1 items-center justify-center gap-1.5 rounded-lg px-2 text-[11px] font-bold transition-colors whitespace-nowrap ${
                rightTab === 'members'
                  ? 'text-zinc-900 dark:text-white'
                  : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              {rightTab === 'members' ? (
                <motion.span
                  layoutId={tabLayoutId}
                  transition={{type: 'spring', stiffness: 440, damping: 34}}
                  className="pointer-events-none absolute inset-0 rounded-lg bg-white shadow-sm dark:bg-[var(--aftloz-surface)]"
                />
              ) : null}
              <Users className="relative z-10 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="relative z-10">Members</span>
              <span className="relative z-10 font-mono text-[10px] tabular-nums opacity-70">
                {members.length}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={rightTab === 'chat'}
              onClick={() => setRightTab('chat')}
              className={`relative flex min-h-[30px] flex-1 items-center justify-center gap-1.5 rounded-lg px-2 text-[11px] font-bold transition-colors whitespace-nowrap ${
                rightTab === 'chat'
                  ? 'text-zinc-900 dark:text-white'
                  : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              {rightTab === 'chat' ? (
                <motion.span
                  layoutId={tabLayoutId}
                  transition={{type: 'spring', stiffness: 440, damping: 34}}
                  className="pointer-events-none absolute inset-0 rounded-lg bg-white shadow-sm dark:bg-[var(--aftloz-surface)]"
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
            className="flex min-h-[32px] min-w-[32px] shrink-0 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/[0.06] dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {rightTab === 'members' ? (
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-2.5 py-4">
            {recentlyJoinedMembers.length > 0 ? (
              <div>
                <p className="flex items-center gap-1.5 px-2 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--aftloz-accent)]">
                  <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>Recently Joined</span>
                </p>
                <div className="mt-1.5 space-y-0.5">
                  {recentlyJoinedMembers.map((m) => {
                    const isVip = m.is_owner === true;
                    const key = buildMemberKey(m.id, m.provider);
                    const isOnline = onlineKeys.has(key);
                    return (
                      <button
                        key={`recent-${key}`}
                        type="button"
                        onClick={(e) => {
                          if (isMobileDrawer) onCloseMobile();
                          popover?.openPopover(m, isMobileDrawer ? null : e.currentTarget);
                        }}
                        className="group flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left transition-colors hover:bg-zinc-200/70 dark:hover:bg-white/[0.05]"
                      >
                        <UserAvatar
                          username={m.username}
                          avatarUrl={m.avatar_url}
                          size="xs"
                          isOwner={isVip}
                        />
                        <span
                          className={`min-w-0 flex-1 truncate text-[11px] font-bold ${
                            isVip
                              ? 'aftloz-owner-rainbow font-extrabold'
                              : 'text-zinc-800 dark:text-zinc-200'
                          }`}
                        >
                          {getDisplayName(m)}
                        </span>
                        <span className="shrink-0 font-mono text-[9px] tabular-nums text-zinc-400">
                          {isOnline ? 'live' : formatRelativeTime(m.created_at)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            <div>
              <p className="flex items-center gap-1.5 px-2 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-emerald-600 dark:text-emerald-400">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]" />
                <span>Online — {onlineMembers.length}</span>
              </p>
              {onlineMembers.length === 0 ? (
                <p className="mt-2 px-2 text-[11px] text-zinc-400 dark:text-zinc-500">
                  No active members online
                </p>
              ) : (
                <div className="mt-1.5 space-y-0.5">
                  {onlineMembers.map((m) => renderMemberRow(m, true, isMobileDrawer))}
                </div>
              )}
            </div>

            <div>
              <p className="px-2 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-500 dark:text-zinc-400">
                Offline — {offlineMembers.length}
              </p>
              {offlineMembers.length === 0 ? (
                <p className="mt-2 px-2 text-[11px] text-zinc-400 dark:text-zinc-500">
                  All members online
                </p>
              ) : (
                <div className="mt-1.5 space-y-0.5">
                  {offlineMembers.map((m) => renderMemberRow(m, false, isMobileDrawer))}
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
                if (isMobileDrawer) onCloseMobile();
                onNavigateToProfile(username);
              }}
            />
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      {/* Desktop Flex Column: sits beside <main> so feed smoothly shrinks & reflows */}
      <aside
        aria-label="Community members and lobby chat"
        aria-hidden={!desktopOpen}
        className={`hidden h-full shrink-0 flex-col overflow-hidden border-zinc-200/75 bg-zinc-50/90 transition-[width,opacity] duration-250 ease-out md:flex dark:border-white/[0.06] dark:bg-[var(--aftloz-rail)]/90 ${
          desktopOpen
            ? 'w-[272px] border-l opacity-100'
            : 'pointer-events-none w-0 border-l-0 opacity-0'
        }`}
      >
        <div className="flex h-full w-[272px] flex-col">
          {renderPanelContent(false)}
        </div>
      </aside>

      {/* Mobile Drawer (< md) */}
      <AnimatePresence>
        {mobileOpen ? (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Community members and lobby chat"
            className="fixed inset-0 z-50 flex justify-end md:hidden"
          >
            <motion.div
              initial={{opacity: 0}}
              animate={{opacity: 1}}
              exit={{opacity: 0}}
              transition={{duration: 0.2}}
              onClick={onCloseMobile}
              className="fixed inset-0 bg-black/60 backdrop-blur-sm"
            />
            <motion.aside
              initial={{x: '100%'}}
              animate={{x: 0}}
              exit={{x: '100%'}}
              transition={{type: 'spring', stiffness: 380, damping: 34}}
              className="relative z-10 ml-auto flex h-full w-[284px] max-w-[85vw] flex-col border-l border-zinc-200/75 bg-zinc-50 shadow-2xl dark:border-white/[0.06] dark:bg-[var(--aftloz-rail)]"
            >
              {renderPanelContent(true)}
            </motion.aside>
          </div>
        ) : null}
      </AnimatePresence>
    </>
  );
}
