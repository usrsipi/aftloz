import {Crown, Users, X} from 'lucide-react';
import {useEffect, useMemo} from 'react';
import {useProfilePopover} from '../../context/ProfilePopoverContext';
import {getDisplayName, getHandleTag, hasDistinctDisplayName} from '../../lib/profileDisplay';
import {calculateMemberPoints, getRankInfo} from '../../lib/ranks';
import {isProfileSuspended, isProfileTimedOut} from '../../services/authService';
import {buildMemberKey} from '../../services/memberService';
import type {MemberProfile} from '../../types/database';
import {ProviderBadge} from './ProviderBadge';
import {UserAvatar} from './UserAvatar';

interface MemberListSidebarProps {
  members: MemberProfile[];
  onlineKeys: Set<string>;
  desktopOpen: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function MemberListSidebar({
  members,
  onlineKeys,
  desktopOpen,
  mobileOpen,
  onCloseMobile,
}: MemberListSidebarProps) {
  const popover = useProfilePopover();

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

    return {onlineMembers: online, offlineMembers: offline};
  }, [members, onlineKeys]);

  const renderMemberRow = (m: MemberProfile, isOnline: boolean, closeOnSelect: boolean) => {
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
        className={`group flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors ${
          isOnline
            ? 'hover:bg-zinc-200/70 dark:hover:bg-zinc-800/70'
            : 'opacity-70 hover:bg-zinc-200/50 hover:opacity-100 dark:hover:bg-zinc-800/50'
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
            className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-zinc-50 dark:border-[var(--aftloz-surface)] ${
              isOnline ? 'bg-emerald-500' : 'bg-zinc-500'
            }`}
          />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1">
            <span
              className={`truncate text-xs font-bold ${
                isVip
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-zinc-800 dark:text-zinc-200'
              }`}
            >
              {getDisplayName(m)}
            </span>
            {isVip ? (
              <Crown
                className="h-3 w-3 shrink-0 text-amber-400 drop-shadow-[0_0_6px_rgba(245,158,11,0.75)]"
                aria-label="Founder"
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
            <span className="block truncate text-[10px] font-bold uppercase tracking-wider text-amber-600/90 dark:text-amber-400/85">
              {hasDistinctDisplayName(m) && getHandleTag(m)
                ? `${getHandleTag(m)} · Founder`
                : 'Founder'}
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

  const panelOpen = desktopOpen || mobileOpen;

  useEffect(() => {
    if (!panelOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobile();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [panelOpen, onCloseMobile]);

  const renderPanelContent = () => (
    <div className="flex h-full flex-col">
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-zinc-200/80 px-4 dark:border-white/[0.07]">
        <div className="flex items-center gap-2">
          <Users className="aftloz-accent-text h-4 w-4" aria-hidden="true" />
          <span className="font-display text-xs font-extrabold uppercase tracking-wider text-zinc-800 dark:text-zinc-100">
            Members — {members.length}
          </span>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close members list"
          className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/[0.06] dark:hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto px-2.5 py-4">
        <div>
          <p className="px-2 text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
            Online — {onlineMembers.length}
          </p>
          {onlineMembers.length === 0 ? (
            <p className="mt-2 px-2 text-[11px] text-zinc-400 dark:text-zinc-500">
              No active members online
            </p>
          ) : (
            <div className="mt-1.5 space-y-0.5">
              {onlineMembers.map((m) => renderMemberRow(m, true, true))}
            </div>
          )}
        </div>

        <div>
          <p className="px-2 text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Offline — {offlineMembers.length}
          </p>
          {offlineMembers.length === 0 ? (
            <p className="mt-2 px-2 text-[11px] text-zinc-400 dark:text-zinc-500">
              All members online
            </p>
          ) : (
            <div className="mt-1.5 space-y-0.5">
              {offlineMembers.map((m) => renderMemberRow(m, false, true))}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div
      aria-hidden={!panelOpen}
      role={panelOpen ? 'dialog' : undefined}
      aria-modal={panelOpen ? 'true' : undefined}
      aria-label="Community members"
      className={`fixed inset-0 z-50 flex justify-end transition-opacity duration-200 ${
        panelOpen ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
      }`}
    >
      <div
        onClick={onCloseMobile}
        className="fixed inset-0 bg-black/55 backdrop-blur-[2px]"
      />
      <aside
        aria-label="Community members"
        className={`relative z-10 ml-auto flex h-full w-[280px] max-w-[85vw] flex-col border-l border-zinc-200/80 bg-zinc-50 shadow-2xl transition-transform duration-200 ease-out dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)] ${
          panelOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        {renderPanelContent()}
      </aside>
    </div>
  );
}
