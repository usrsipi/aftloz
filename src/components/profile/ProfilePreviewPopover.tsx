import {
  ArrowLeftRight,
  Check,
  Clock,
  Crown,
  ExternalLink,
  Loader2,
  MessageCircle,
  ShieldAlert,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {useCallback, useEffect, useLayoutEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {useProfilePopover} from '../../context/ProfilePopoverContext';
import {useToast} from '../../context/ToastContext';
import type {AchievementStats} from '../../lib/achievements';
import {getDisplayName, getHandleTag, hasDistinctDisplayName} from '../../lib/profileDisplay';
import {isSafeHttpUrl} from '../../lib/validation';
import {achievementService} from '../../services/achievementService';
import {authService} from '../../services/authService';
import {
  friendService,
  type PairFriendshipState,
} from '../../services/friendService';
import {buildMemberKey} from '../../services/memberService';
import type {
  AuthProviderType,
  MemberProfile,
  ProfileSummary,
} from '../../types/database';
import {ProviderBadge} from '../layout/ProviderBadge';
import {UserAvatar} from '../layout/UserAvatar';
import {OgFoundingBadge} from '../og/OgFoundingBadge';
import {TradeAchievements} from './TradeAchievements';

export function ProfilePreviewPopover() {
  const ctx = useProfilePopover();
  const {showError, showSuccess} = useToast();
  const cardRef = useRef<HTMLDivElement | null>(null);

  const [fetchedProfile, setFetchedProfile] = useState<MemberProfile | null>(null);
  const [achievementStats, setAchievementStats] = useState<AchievementStats | null>(null);
  const [friendship, setFriendship] = useState<PairFriendshipState>({
    status: 'none',
    friendshipId: null,
  });
  const [loadingFriendship, setLoadingFriendship] = useState(false);
  const [friendBusy, setFriendBusy] = useState(false);
  const [positionStyle, setPositionStyle] = useState<{top: number; left: number} | null>(
    null,
  );

  const target = ctx?.target ?? null;

  const baseProfile = target?.profile ?? null;
  const targetKey = baseProfile
    ? buildMemberKey(baseProfile.id, baseProfile.provider)
    : null;

  const directoryMatch =
    targetKey && ctx ? ctx.membersByKey.get(targetKey) ?? null : null;

  const resolvedProfile: (ProfileSummary & Partial<MemberProfile>) | null =
    fetchedProfile &&
    baseProfile &&
    fetchedProfile.id === baseProfile.id
      ? fetchedProfile
      : directoryMatch ?? baseProfile;

  const targetProvider = (resolvedProfile?.provider ?? 'google') as AuthProviderType;
  const isOwnCard = Boolean(
    ctx?.currentUserId &&
      resolvedProfile &&
      ctx.currentUserId === resolvedProfile.id &&
      (!ctx.currentProvider || targetProvider === ctx.currentProvider),
  );
  const isOnline = Boolean(targetKey && ctx?.onlineKeys.has(targetKey));

  useEffect(() => {
    setFetchedProfile(null);
    setAchievementStats(null);
    setFriendship({status: 'none', friendshipId: null});
    if (!target || !baseProfile) return;

    let cancelled = false;
    const resolvedBaseProvider = (baseProfile.provider ?? 'google') as AuthProviderType;

    if (!directoryMatch && baseProfile.username) {
      void authService
        .getProfileByUsername(baseProfile.username)
        .then((full) => {
          if (!cancelled && full) setFetchedProfile(full);
        })
        .catch(() => undefined);
    }

    void achievementService
      .fetchProfileAchievementStats(baseProfile.id, resolvedBaseProvider, {
        successful_trades_count:
          directoryMatch?.successful_trades_count ??
          baseProfile.successful_trades_count ??
          0,
        has_crew: Boolean(directoryMatch?.crew_id || directoryMatch?.crew || baseProfile.crew),
      })
      .then((stats) => {
        if (!cancelled) setAchievementStats(stats);
      })
      .catch(() => undefined);

    if (
      ctx?.currentUserId &&
      ctx.currentProvider &&
      !(
        ctx.currentUserId === baseProfile.id &&
        ctx.currentProvider === resolvedBaseProvider
      )
    ) {
      setLoadingFriendship(true);
      void friendService
        .getFriendshipStatus(
          ctx.currentUserId,
          ctx.currentProvider,
          baseProfile.id,
          resolvedBaseProvider,
        )
        .then((res) => {
          if (!cancelled) setFriendship(res);
        })
        .catch(() => undefined)
        .finally(() => {
          if (!cancelled) setLoadingFriendship(false);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [target, baseProfile, directoryMatch, ctx?.currentUserId, ctx?.currentProvider]);

  useEffect(() => {
    if (!target || !ctx) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') ctx.closePopover();
    };
    const onMouseDown = (e: MouseEvent) => {
      if (cardRef.current && !cardRef.current.contains(e.target as Node)) {
        ctx.closePopover();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onMouseDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onMouseDown);
    };
  }, [target, ctx]);

  const computePosition = useCallback(() => {
    if (typeof window === 'undefined' || window.innerWidth < 640) {
      setPositionStyle(null);
      return;
    }
    const rect = target?.anchorRect;
    const cardEl = cardRef.current;
    if (!rect || !cardEl) {
      setPositionStyle(null);
      return;
    }

    const margin = 12;
    const measured = cardEl.getBoundingClientRect();
    const cardWidth = measured.width > 0 ? measured.width : 320;
    const cardHeight = measured.height > 0 ? measured.height : 360;

    let left = rect.left;
    if (rect.left > window.innerWidth - cardWidth - margin) {
      left = Math.max(margin, rect.left - cardWidth - 10);
    }
    left = Math.max(margin, Math.min(left, window.innerWidth - cardWidth - margin));

    let top = rect.bottom + 8;
    if (top + cardHeight > window.innerHeight - margin) {
      const flippedTop = rect.top - cardHeight - 8;
      top = flippedTop >= margin ? flippedTop : window.innerHeight - cardHeight - margin;
    }
    top = Math.max(margin, Math.min(top, window.innerHeight - cardHeight - margin));

    setPositionStyle({
      top: Math.round(top),
      left: Math.round(left),
    });
  }, [target?.anchorRect]);

  useLayoutEffect(() => {
    if (!target || !resolvedProfile) {
      setPositionStyle(null);
      return;
    }
    computePosition();
    const handleReposition = () => computePosition();
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [
    target,
    resolvedProfile,
    achievementStats,
    friendship.status,
    loadingFriendship,
    computePosition,
  ]);

  if (!ctx || !target || !resolvedProfile || typeof document === 'undefined') {
    return null;
  }

  const safeBanner = isSafeHttpUrl(resolvedProfile.banner_url)
    ? resolvedProfile.banner_url!
    : null;
  const bannerPosY =
    typeof resolvedProfile.banner_position_y === 'number'
      ? Math.max(0, Math.min(100, resolvedProfile.banner_position_y))
      : 50;
  const isVipOwner = resolvedProfile.is_owner === true;

  const handleAddFriend = async () => {
    if (!ctx.currentUserId || !ctx.currentProvider) {
      ctx.closePopover();
      ctx.onRequireSignIn('Sign in with Discord or Google to add friends.');
      return;
    }
    setFriendBusy(true);
    try {
      const created = await friendService.sendFriendRequest(
        ctx.currentUserId,
        ctx.currentProvider,
        resolvedProfile.id,
        targetProvider,
      );
      setFriendship({status: 'pending_outgoing', friendshipId: created.id});
      showSuccess(
        'Friend request sent',
        resolvedProfile.username ? `@${resolvedProfile.username}` : undefined,
      );
    } catch (err) {
      showError('Friend request failed', err);
    } finally {
      setFriendBusy(false);
    }
  };

  const handleAcceptFriend = async () => {
    if (!ctx.currentUserId || !ctx.currentProvider || !friendship.friendshipId) {
      return;
    }
    const prev = friendship;
    setFriendship({status: 'accepted', friendshipId: friendship.friendshipId});
    setFriendBusy(true);
    try {
      await friendService.acceptFriendRequest(
        friendship.friendshipId,
        ctx.currentUserId,
        ctx.currentProvider,
        resolvedProfile.id,
        targetProvider,
      );
      showSuccess(
        'Friend added',
        resolvedProfile.username ? `@${resolvedProfile.username}` : undefined,
      );
    } catch (err) {
      setFriendship(prev);
      showError('Could not accept request', err);
    } finally {
      setFriendBusy(false);
    }
  };

  return createPortal(
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px] ${
        positionStyle
          ? 'sm:block sm:bg-transparent sm:p-0 sm:backdrop-blur-none'
          : 'sm:bg-black/50 sm:backdrop-blur-[2px]'
      }`}
    >
      <div
        ref={cardRef}
        role="dialog"
        aria-label={`Profile preview for @${resolvedProfile.username ?? 'member'}`}
        style={
          positionStyle
            ? {top: `${positionStyle.top}px`, left: `${positionStyle.left}px`}
            : undefined
        }
        className={`max-h-[calc(100vh-24px)] w-full max-w-[320px] overflow-y-auto overflow-x-hidden rounded-2xl border bg-white shadow-2xl dark:bg-[var(--aftloz-surface)] ${
          positionStyle ? 'sm:fixed' : ''
        } ${
          isVipOwner
            ? 'border-[#E5B44C]/60'
            : 'border-zinc-200/80 dark:border-white/[0.09]'
        }`}
      >
        {/* Mini 3:1 Banner */}
        <div className="relative aspect-[3/1] w-full shrink-0 overflow-hidden bg-zinc-900">
          {safeBanner ? (
            <img
              src={safeBanner}
              alt=""
              referrerPolicy="no-referrer"
              style={{objectPosition: `center ${bannerPosY}%`}}
              className="h-full w-full object-cover"
            />
          ) : resolvedProfile.discord_accent_color ? (
            <div
              className="h-full w-full"
              style={{
                background: `radial-gradient(circle at 80% 20%, ${resolvedProfile.discord_accent_color}66, transparent 60%), linear-gradient(135deg, ${resolvedProfile.discord_accent_color}38 0%, #090a0f 85%)`,
              }}
            />
          ) : (
            <div className="h-full w-full bg-[radial-gradient(circle_at_80%_20%,var(--aftloz-accent-soft),transparent_55%),radial-gradient(circle_at_15%_85%,rgba(239,68,68,0.2),transparent_50%),linear-gradient(135deg,#17131a_0%,#0A090B_70%,#141118_100%)]" />
          )}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
          <button
            type="button"
            onClick={ctx.closePopover}
            aria-label="Close preview"
            className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 pt-0">
          <div className="relative -mt-7 flex items-end justify-between">
            <div className="relative">
              <UserAvatar
                username={resolvedProfile.username}
                avatarUrl={resolvedProfile.avatar_url}
                size="lg"
                isOwner={isVipOwner}
                className="h-14 w-14 ring-4 ring-white dark:ring-[var(--aftloz-surface)]"
              />
              <span
                title={isOnline ? 'Online' : 'Offline'}
                className={`absolute bottom-0.5 right-0.5 h-3.5 w-3.5 rounded-full border-2 border-white dark:border-[var(--aftloz-surface)] ${
                  isOnline ? 'bg-[#8BA695]' : 'bg-zinc-500'
                }`}
              />
            </div>

            {isVipOwner ? (
              <span className="aftloz-owner-badge-rainbow mb-1 inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-extrabold tracking-wide text-[#7A613E] dark:text-[#DFCFAF]">
                <Crown className="h-3 w-3 fill-[#C9B086]/40 text-[#C9B086]" aria-hidden="true" />
                <span>Owner</span>
              </span>
            ) : null}
          </div>

          <div className="mt-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <p
                className={`truncate font-display text-base font-extrabold ${
                  isVipOwner ? 'aftloz-owner-rainbow' : 'text-zinc-900 dark:text-white'
                }`}
              >
                {getDisplayName(resolvedProfile)}
              </p>
              <ProviderBadge provider={targetProvider} compact />
              <OgFoundingBadge ogNumber={resolvedProfile.og_number} />
              {isVipOwner ? (
                <Crown
                  className="h-4 w-4 shrink-0 text-[#E5B44C]"
                  aria-label="Owner"
                />
              ) : null}
              {resolvedProfile.crew ? (
                <span
                  title={`Crew: ${resolvedProfile.crew.crew_name}`}
                  className="aftloz-accent-soft inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-bold text-[var(--aftloz-accent)]"
                >
                  <Users className="h-2.5 w-2.5" aria-hidden="true" />
                  {resolvedProfile.crew.crew_tag ? (
                    <span className="font-mono tracking-wider">[{resolvedProfile.crew.crew_tag}]</span>
                  ) : (
                    <span>{resolvedProfile.crew.crew_name}</span>
                  )}
                </span>
              ) : null}
            </div>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
              {hasDistinctDisplayName(resolvedProfile) && getHandleTag(resolvedProfile) ? (
                <span className="mr-1.5 font-mono font-semibold text-zinc-700 dark:text-zinc-300">
                  {getHandleTag(resolvedProfile)} ·
                </span>
              ) : null}
              <span className="capitalize">
                {isOnline ? 'Online now' : 'Offline'} · {targetProvider}
              </span>
            </p>

            {resolvedProfile.bio ? (
              <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                {resolvedProfile.bio}
              </p>
            ) : (
              <p className="mt-2 text-xs italic text-zinc-400 dark:text-[#a1a1aa]">
                AFTLOZ member
              </p>
            )}

            <TradeAchievements
              stats={achievementStats}
              completedCount={resolvedProfile.successful_trades_count}
              compact
            />
          </div>

          <div className="mt-4 flex flex-col gap-2">
            {!isOwnCard ? (
              <div className="flex items-center gap-2">
                {loadingFriendship ? (
                  <div className="flex h-10 flex-1 items-center justify-center rounded-xl border border-zinc-200 dark:border-zinc-800">
                    <Loader2 className="h-4 w-4 animate-spin text-zinc-400" />
                  </div>
                ) : friendship.status === 'accepted' ? (
                  <button
                    type="button"
                    onClick={() => {
                      ctx.closePopover();
                      ctx.onOpenDMWithProfile({
                        id: resolvedProfile.id,
                        provider: targetProvider,
                        username: resolvedProfile.username,
                        avatar_url: resolvedProfile.avatar_url,
                        is_owner: resolvedProfile.is_owner,
                      });
                    }}
                    className="aftloz-accent-bg flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-extrabold hover:brightness-110"
                  >
                    <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Send DM</span>
                  </button>
                ) : friendship.status === 'pending_outgoing' ? (
                  <button
                    type="button"
                    disabled
                    className="flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#C9B086]/40 bg-[#C9B086]/10 px-3 text-xs font-bold text-[#7A613E] dark:text-[#C9B086]"
                  >
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Request Sent</span>
                  </button>
                ) : friendship.status === 'pending_incoming' ? (
                  <button
                    type="button"
                    disabled={friendBusy}
                    onClick={() => void handleAcceptFriend()}
                    className="flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#8BA695] px-3 text-xs font-extrabold text-white hover:brightness-110 disabled:opacity-50"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Accept Friend</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={friendBusy}
                    onClick={() => void handleAddFriend()}
                    className="aftloz-accent-soft flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold text-[var(--aftloz-accent)] hover:brightness-110 disabled:opacity-50"
                  >
                    {friendBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>Add Friend</span>
                  </button>
                )}

                {friendship.status === 'accepted' ? (
                  <span
                    aria-label="Friends"
                    className="flex h-10 items-center gap-1 rounded-xl border border-[#8BA695]/40 bg-[#8BA695]/12 px-2.5 text-[11px] font-bold text-[#5F7C6A] dark:text-[#A9C2B2]"
                  >
                    <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Friends</span>
                  </span>
                ) : null}

                {ctx.onRequestTradeWithProfile ? (
                  <button
                    type="button"
                    onClick={() => {
                      const targetSummary: ProfileSummary = {
                        id: resolvedProfile.id,
                        provider: targetProvider,
                        username: resolvedProfile.username,
                        display_name: resolvedProfile.display_name,
                        avatar_url: resolvedProfile.avatar_url,
                        is_owner: resolvedProfile.is_owner,
                        discord_accent_color: resolvedProfile.discord_accent_color,
                      };
                      ctx.closePopover();
                      ctx.onRequestTradeWithProfile?.(targetSummary);
                    }}
                    className="flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-zinc-200/80 bg-zinc-50 px-3 text-xs font-bold text-zinc-800 transition-colors hover:bg-zinc-100 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-zinc-100 dark:hover:bg-white/[0.08]"
                  >
                    <ArrowLeftRight
                      className="aftloz-accent-text h-3.5 w-3.5"
                      aria-hidden="true"
                    />
                    <span>Trade</span>
                  </button>
                ) : null}
              </div>
            ) : null}

            {resolvedProfile.username ? (
              <button
                type="button"
                onClick={() => {
                  const uname = resolvedProfile.username;
                  ctx.closePopover();
                  if (uname) ctx.onNavigateToProfile(uname);
                }}
                className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs font-bold text-zinc-800 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-zinc-100 dark:hover:bg-zinc-800"
              >
                <span>View Full Profile</span>
                <ExternalLink className="h-3.5 w-3.5 opacity-75" aria-hidden="true" />
              </button>
            ) : null}

            {ctx.isCurrentUserOwner && !isOwnCard && !isVipOwner && ctx.onModerateUser ? (
              <button
                type="button"
                onClick={() => {
                  const targetProfile = resolvedProfile;
                  ctx.closePopover();
                  ctx.onModerateUser?.(targetProfile);
                }}
                className="flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-[#B87A70]/45 bg-[#B87A70]/10 px-3 text-xs font-extrabold text-[#8C5249] transition-colors hover:bg-[#B87A70]/20 dark:text-[#B87A70]"
              >
                <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Moderate User</span>
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
