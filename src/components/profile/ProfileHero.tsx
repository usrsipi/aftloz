import {
  ArrowLeftRight,
  Camera,
  Check,
  Clock,
  Copy,
  Crown,
  Edit3,
  ExternalLink,
  Loader2,
  MessageCircle,
  ShieldAlert,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {motion, useReducedMotion} from 'motion/react';
import {useState, type ChangeEvent, type RefObject} from 'react';
import {createPortal} from 'react-dom';
import {useToast} from '../../context/ToastContext';
import type {AchievementStats} from '../../lib/achievements';
import {getDisplayName, getHandleTag, hasDistinctDisplayName} from '../../lib/profileDisplay';
import {calculateMemberPoints, getRankInfo} from '../../lib/ranks';
import {isSafeHttpUrl} from '../../lib/validation';
import type {PairFriendshipState} from '../../services/friendService';
import type {AuthProviderType, Profile} from '../../types/database';
import {ProviderBadge} from '../layout/ProviderBadge';
import {UserAvatar} from '../layout/UserAvatar';
import {OgFoundingBadge} from '../og/OgFoundingBadge';
import {OgSpotsBanner} from '../og/OgSpotsBanner';
import {CountryFlag} from './CountryFlag';
import {TradeAchievements} from './TradeAchievements';

interface ProfileHeroProps {
  profile: Profile;
  isOwnProfile: boolean;
  isViewerOwner?: boolean;
  isEditing: boolean;
  saving: boolean;
  bannerSaving?: boolean;
  displayedBannerUrl: string | null;
  bannerInputRef: RefObject<HTMLInputElement | null>;
  stats: {
    totalPosts: number;
    audioCount: number;
    videoCount: number;
    reactionTotal: number;
  };
  achievementStats?: AchievementStats | null;
  friendshipState?: PairFriendshipState;
  friendBusy?: boolean;
  onSendFriendRequest?: () => Promise<void>;
  onAcceptFriendRequest?: () => Promise<void>;
  onRemoveOrDeclineFriend?: () => Promise<void>;
  onOpenDM?: () => void;
  onRequestTrade?: () => void;
  onModerateUser?: () => void;
  onBannerSelect: (e: ChangeEvent<HTMLInputElement>) => void;
  onRemoveBanner: () => Promise<void>;
  onBannerLoadError: () => void;
  onToggleEdit: () => void;
  currentUserId?: string | null;
  currentProvider?: AuthProviderType | null;
  onProfileUpdated?: (profile: Profile) => void;
  onRequireSignIn?: (reason?: string) => void;
}

function YouTubeIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0 fill-current" aria-hidden="true">
      <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814ZM9.545 15.568V8.432L15.818 12l-6.273 3.568Z" />
    </svg>
  );
}

function TikTokIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0 fill-current" aria-hidden="true">
      <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1v-3.5a6.37 6.37 0 0 0-.79-.05A6.34 6.34 0 0 0 3.15 15a6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.34-6.34V8.87a8.16 8.16 0 0 0 4.76 1.52v-3.4a4.85 4.85 0 0 1-1-.3Z" />
    </svg>
  );
}

function DiscordIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0 fill-current" aria-hidden="true">
      <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03ZM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418Zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418Z" />
    </svg>
  );
}

function InstagramIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0 fill-current" aria-hidden="true">
      <path d="M7.75 2h8.5A5.75 5.75 0 0 1 22 7.75v8.5A5.75 5.75 0 0 1 16.25 22h-8.5A5.75 5.75 0 0 1 2 16.25v-8.5A5.75 5.75 0 0 1 7.75 2Zm0 1.8A3.95 3.95 0 0 0 3.8 7.75v8.5a3.95 3.95 0 0 0 3.95 3.95h8.5a3.95 3.95 0 0 0 3.95-3.95v-8.5a3.95 3.95 0 0 0-3.95-3.95h-8.5Zm9.65 1.5a1.25 1.25 0 1 1 0 2.5 1.25 1.25 0 0 1 0-2.5ZM12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10Zm0 1.8a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4Z" />
    </svg>
  );
}

function RobloxIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0 fill-current" aria-hidden="true">
      <path d="M5.164 0L.16 18.928l18.836 5.072L24 5.072 5.164 0ZM9.74 14.374l-.932-3.479 3.479-.932.932 3.479-3.479.932Z" />
    </svg>
  );
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function ProfileHero({
  profile,
  isOwnProfile,
  isViewerOwner = false,
  isEditing,
  saving,
  bannerSaving = false,
  displayedBannerUrl,
  bannerInputRef,
  stats,
  achievementStats,
  friendshipState,
  friendBusy = false,
  onSendFriendRequest,
  onAcceptFriendRequest,
  onRemoveOrDeclineFriend,
  onOpenDM,
  onRequestTrade,
  onModerateUser,
  onBannerSelect,
  onRemoveBanner,
  onBannerLoadError,
  onToggleEdit,
  currentUserId = null,
  currentProvider = null,
  onProfileUpdated,
  onRequireSignIn,
}: ProfileHeroProps) {
  const prefersReducedMotion = useReducedMotion();
  const {showError, showSuccess} = useToast();
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedDiscord, setCopiedDiscord] = useState(false);
  const [copiedRoblox, setCopiedRoblox] = useState(false);
  const [confirmRemoveBanner, setConfirmRemoveBanner] = useState(false);

  const shareableUrl = profile.username
    ? `${window.location.origin}/${profile.username}`
    : window.location.origin;

  const safeYouTube = isSafeHttpUrl(profile.youtube_url) ? profile.youtube_url! : null;
  const safeTikTok = isSafeHttpUrl(profile.tiktok_url) ? profile.tiktok_url! : null;
  const safeInstagram = isSafeHttpUrl(profile.instagram_url) ? profile.instagram_url! : null;

  const discordValue = profile.discord_handle?.trim() || null;
  const isDiscordUrl = discordValue ? isSafeHttpUrl(discordValue) : false;

  const robloxValue = profile.roblox_url?.trim() || null;
  const isRobloxUrl = robloxValue ? isSafeHttpUrl(robloxValue) : false;

  const hasSocialLinks = Boolean(
    safeYouTube || safeTikTok || safeInstagram || discordValue || robloxValue,
  );

  const bannerPositionY =
    typeof profile.banner_position_y === 'number' && Number.isFinite(profile.banner_position_y)
      ? Math.max(0, Math.min(100, profile.banner_position_y))
      : 50;

  const handleCopyLink = async () => {
    const ok = await copyText(shareableUrl);
    if (ok) {
      setCopiedLink(true);
      showSuccess('Link copied', shareableUrl);
      window.setTimeout(() => setCopiedLink(false), 2200);
    } else {
      showError('Copy failed', 'Could not access clipboard.');
    }
  };

  const handleCopyDiscord = async (handle: string) => {
    if (await copyText(handle)) {
      setCopiedDiscord(true);
      showSuccess('Discord copied', handle);
      window.setTimeout(() => setCopiedDiscord(false), 2200);
    }
  };

  const handleCopyRoblox = async (handle: string) => {
    if (await copyText(handle)) {
      setCopiedRoblox(true);
      showSuccess('Roblox username copied', handle);
      window.setTimeout(() => setCopiedRoblox(false), 2200);
    }
  };

  const friendStatus = friendshipState?.status ?? 'none';

  const rank = getRankInfo(
    calculateMemberPoints({
      dropsCount: stats.totalPosts,
      tradeWinsCount: profile.successful_trades_count ?? 0,
      fireCount: stats.reactionTotal,
      streakDays: profile.streak_days ?? 0,
    }),
  );

  const handleTag = hasDistinctDisplayName(profile) ? getHandleTag(profile) : null;
  const streakDays = profile.streak_days ?? 0;
  const completedTrades = profile.successful_trades_count ?? 0;
  const socialChipClass =
    'inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-zinc-200/80 bg-zinc-50/70 px-3 text-xs font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:bg-zinc-100 hover:text-zinc-900 dark:border-white/[0.06] dark:bg-white/[0.03] dark:text-zinc-300 dark:hover:border-white/[0.12] dark:hover:bg-white/[0.06] dark:hover:text-white whitespace-nowrap';

  return (
    <>
      <div className="relative z-0 aspect-[3.4/1] w-full max-h-56 overflow-hidden rounded-t-2xl bg-zinc-950">
        {displayedBannerUrl ? (
          <img
            src={displayedBannerUrl}
            alt={`@${profile.username ?? 'member'} banner`}
            referrerPolicy="no-referrer"
            onError={onBannerLoadError}
            style={{objectPosition: `center ${bannerPositionY}%`}}
            className="h-full w-full object-cover"
          />
        ) : profile.discord_accent_color ? (
          <div
            className="relative h-full w-full"
            style={{
              background: `radial-gradient(circle at 82% 20%, ${profile.discord_accent_color}55, transparent 58%), linear-gradient(135deg, ${profile.discord_accent_color}26 0%, #09090b 85%)`,
            }}
          />
        ) : (
          <div
            className="relative h-full w-full"
            style={{
              background:
                'radial-gradient(ellipse at 78% 15%, var(--aftloz-accent-soft), transparent 58%), radial-gradient(ellipse at 18% 90%, rgba(255,255,255,0.035), transparent 52%), linear-gradient(160deg, #16161a 0%, #09090b 75%)',
            }}
          />
        )}

        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-white via-transparent to-black/20 dark:from-[var(--aftloz-surface)] dark:via-black/15 dark:to-black/15" />

        {isOwnProfile ? (
          <>
            <input
              ref={bannerInputRef}
              id="profile-banner-input"
              type="file"
              accept=".jpg,.jpeg,.png,.webp,.gif,image/*"
              disabled={saving || bannerSaving}
              onChange={onBannerSelect}
              className="sr-only"
            />
            <div className="absolute right-3 top-3 flex items-center gap-2">
              {displayedBannerUrl ? (
                <button
                  type="button"
                  onClick={() => setConfirmRemoveBanner(true)}
                  disabled={saving || bannerSaving}
                  aria-label="Remove banner"
                  className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/15 bg-black/70 px-3 text-xs font-semibold text-white transition-colors hover:bg-black/90 disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Remove</span>
                </button>
              ) : null}
              <label
                htmlFor="profile-banner-input"
                aria-label={displayedBannerUrl ? 'Replace banner' : 'Upload banner'}
                className="flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-black/75 px-3 text-xs font-semibold text-white transition-colors hover:bg-black/90"
              >
                {bannerSaving ? (
                  <Loader2 className="aftloz-accent-text h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Camera className="aftloz-accent-text h-3.5 w-3.5" />
                )}
                <span>
                  {bannerSaving
                    ? 'Saving...'
                    : displayedBannerUrl
                      ? 'Replace Banner'
                      : 'Upload Banner'}
                </span>
              </label>
            </div>
          </>
        ) : null}
      </div>

      <div className="px-5 pb-5 pt-4 sm:px-7 sm:pb-6">
        {/* Identity Header Row */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex items-end gap-4">
            <div className="relative z-20 -mt-12 shrink-0 sm:-mt-14">
              <UserAvatar
                username={profile.username}
                avatarUrl={profile.avatar_url}
                size="lg"
                isOwner={profile.is_owner === true}
                rankRingClass={rank.ringClass}
                className="h-16 w-16 ring-4 ring-white sm:h-20 sm:w-20 dark:ring-[var(--aftloz-surface)]"
              />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1
                  className={`truncate font-display text-2xl font-extrabold tracking-tight ${
                    profile.is_owner === true
                      ? 'aftloz-owner-rainbow'
                      : 'text-zinc-900 dark:text-white'
                  }`}
                >
                  {getDisplayName(profile)}
                </h1>
                {profile.crew?.crew_tag ? (
                  <span
                    title={`Crew: ${profile.crew.crew_name}`}
                    className="rounded-md border border-zinc-200/80 bg-zinc-100 px-1.5 py-0.5 font-mono text-[11px] font-bold tracking-wider text-zinc-700 dark:border-white/[0.1] dark:bg-white/[0.06] dark:text-zinc-200"
                  >
                    [{profile.crew.crew_tag}]
                  </span>
                ) : null}
                <CountryFlag code={profile.country_code} size="md" />
                <ProviderBadge provider={profile.provider ?? profile.auth_provider} />
                <OgFoundingBadge ogNumber={profile.og_number} size="sm" />
                {profile.is_owner === true ? (
                  <span className="aftloz-owner-badge-rainbow inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-bold tracking-wide text-[#9E731A] dark:text-[#F0CA73]">
                    <Crown className="h-3 w-3 text-[#E5B44C]" aria-hidden="true" />
                    <span>Owner</span>
                  </span>
                ) : null}
              </div>

              {/* Crisp Single Metadata Line */}
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400">
                {handleTag ? (
                  <span className="font-mono font-semibold text-zinc-700 dark:text-zinc-300">
                    {handleTag}
                  </span>
                ) : null}
                {handleTag ? <span aria-hidden="true">·</span> : null}
                <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                  Lv.{rank.level} {rank.title}
                </span>
                {streakDays > 0 ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono font-semibold tabular-nums text-[var(--aftloz-accent)]">
                      {streakDays}d streak
                    </span>
                  </>
                ) : null}
              </div>

              {profile.crew ? (
                <div
                  title={`Crew: ${profile.crew.crew_name}`}
                  className="mt-2.5 inline-flex items-center gap-2 rounded-xl border border-zinc-200/80 bg-zinc-50 px-2.5 py-1.5 dark:border-white/[0.09] dark:bg-white/[0.04]"
                >
                  {profile.crew.logo_url && isSafeHttpUrl(profile.crew.logo_url) ? (
                    <img
                      src={profile.crew.logo_url}
                      alt=""
                      className="h-5 w-5 shrink-0 rounded-md object-cover"
                    />
                  ) : (
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-zinc-200/80 text-zinc-600 dark:bg-white/[0.08] dark:text-zinc-300">
                      <Users className="h-3 w-3" aria-hidden="true" />
                    </span>
                  )}
                  <span className="text-[11px] text-zinc-500 dark:text-zinc-400">Crew</span>
                  <span className="text-xs font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
                    {profile.crew.crew_name}
                  </span>
                  {profile.crew.crew_tag ? (
                    <span className="rounded border border-zinc-200/80 bg-zinc-100 px-1 py-0.5 font-mono text-[10px] font-bold tracking-wider text-zinc-600 dark:border-white/[0.1] dark:bg-white/[0.06] dark:text-zinc-300">
                      [{profile.crew.crew_tag}]
                    </span>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>

          {/* Primary Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <motion.button
              type="button"
              onClick={handleCopyLink}
              whileTap={prefersReducedMotion ? undefined : {scale: 0.97}}
              className={`flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                copiedLink
                  ? 'aftloz-accent-soft'
                  : 'border-zinc-200/80 bg-zinc-50 text-zinc-800 hover:bg-zinc-100 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-100 dark:hover:bg-white/[0.07]'
              }`}
            >
              {copiedLink ? (
                <Check className="aftloz-accent-text h-3.5 w-3.5" />
              ) : (
                <Copy className="aftloz-accent-text h-3.5 w-3.5" />
              )}
              <span>{copiedLink ? 'Copied' : 'Copy Link'}</span>
            </motion.button>

            {isOwnProfile ? (
              <button
                type="button"
                onClick={onToggleEdit}
                className={`flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  isEditing
                    ? 'aftloz-accent-soft'
                    : 'border-zinc-200/80 bg-zinc-50 text-zinc-800 hover:bg-zinc-100 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-100 dark:hover:bg-white/[0.07]'
                }`}
              >
                {isEditing ? <X className="h-3.5 w-3.5" /> : <Edit3 className="h-3.5 w-3.5" />}
                <span>{isEditing ? 'Close' : 'Edit Profile'}</span>
              </button>
            ) : (
              <>
                {friendStatus === 'none' && onSendFriendRequest ? (
                  <button
                    type="button"
                    disabled={friendBusy}
                    onClick={() => void onSendFriendRequest()}
                    className="aftloz-accent-soft flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3.5 text-xs font-semibold transition-colors hover:brightness-110 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    {friendBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <UserPlus className="h-3.5 w-3.5" />
                    )}
                    <span>Add Friend</span>
                  </button>
                ) : null}

                {friendStatus === 'pending_outgoing' && onRemoveOrDeclineFriend ? (
                  <button
                    type="button"
                    disabled={friendBusy}
                    onClick={() => void onRemoveOrDeclineFriend()}
                    title="Click to cancel friend request"
                    className="flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#C9B086]/35 bg-[#C9B086]/10 px-3.5 text-xs font-semibold text-[#7A613E] transition-colors hover:border-[#B87A70]/45 hover:bg-[#B87A70]/10 hover:text-[#B87A70] disabled:opacity-50 dark:text-[#DFCFAF] whitespace-nowrap shrink-0"
                  >
                    {friendBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Clock className="h-3.5 w-3.5" />
                    )}
                    <span>Pending</span>
                  </button>
                ) : null}

                {friendStatus === 'pending_incoming' ? (
                  <>
                    {onAcceptFriendRequest ? (
                      <button
                        type="button"
                        disabled={friendBusy}
                        onClick={() => void onAcceptFriendRequest()}
                        className="flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#8BA695] px-3.5 text-xs font-bold text-white transition-all hover:brightness-110 disabled:opacity-50 whitespace-nowrap shrink-0"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>Accept</span>
                      </button>
                    ) : null}
                    {onRemoveOrDeclineFriend ? (
                      <button
                        type="button"
                        disabled={friendBusy}
                        onClick={() => void onRemoveOrDeclineFriend()}
                        className="flex min-h-[40px] items-center gap-1.5 rounded-lg border border-zinc-200 px-3 text-xs font-semibold text-zinc-600 hover:bg-zinc-100 disabled:opacity-50 dark:border-white/[0.08] dark:text-zinc-300 dark:hover:bg-white/[0.06] whitespace-nowrap shrink-0"
                      >
                        <span>Decline</span>
                      </button>
                    ) : null}
                  </>
                ) : null}

                {friendStatus === 'accepted' && onRemoveOrDeclineFriend ? (
                  <button
                    type="button"
                    disabled={friendBusy}
                    onClick={() => void onRemoveOrDeclineFriend()}
                    title="Click to unfriend"
                    className="flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#8BA695]/35 bg-[#8BA695]/10 px-3.5 text-xs font-semibold text-[#5F7C6A] transition-colors hover:border-[#B87A70]/45 hover:bg-[#B87A70]/10 hover:text-[#B87A70] disabled:opacity-50 dark:text-[#A9C2B2] whitespace-nowrap shrink-0"
                  >
                    {friendBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <UserCheck className="h-3.5 w-3.5" />
                    )}
                    <span>Friends</span>
                  </button>
                ) : null}

                {onRequestTrade ? (
                  <button
                    type="button"
                    onClick={onRequestTrade}
                    className="flex min-h-[40px] items-center gap-1.5 rounded-lg border border-zinc-200/80 bg-zinc-50 px-3.5 text-xs font-semibold text-zinc-800 transition-colors hover:bg-zinc-100 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-100 dark:hover:bg-white/[0.07] whitespace-nowrap shrink-0"
                  >
                    <ArrowLeftRight className="aftloz-accent-text h-3.5 w-3.5" />
                    <span>Trade</span>
                  </button>
                ) : null}

                {onOpenDM ? (
                  <button
                    type="button"
                    onClick={onOpenDM}
                    className="aftloz-accent-bg flex min-h-[40px] items-center gap-1.5 rounded-lg px-3.5 text-xs font-bold transition-all hover:brightness-110 whitespace-nowrap shrink-0"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>Message</span>
                  </button>
                ) : null}

                {isViewerOwner && !profile.is_owner && onModerateUser ? (
                  <button
                    type="button"
                    onClick={onModerateUser}
                    className="flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#B87A70]/40 bg-[#B87A70]/10 px-3 text-xs font-semibold text-[#8C5249] transition-colors hover:bg-[#B87A70]/15 dark:text-[#D19E95] whitespace-nowrap shrink-0"
                  >
                    <ShieldAlert className="h-3.5 w-3.5" />
                    <span>Moderate</span>
                  </button>
                ) : null}
              </>
            )}
          </div>
        </div>

        {/* Bio */}
        {profile.bio ? (
          <p className="mt-4 max-w-2xl whitespace-pre-line text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
            {profile.bio}
          </p>
        ) : isOwnProfile ? (
          <p className="mt-4 text-xs text-zinc-400 dark:text-[#a1a1aa]">No bio yet.</p>
        ) : null}

        {/* Social Links — understated 1px monochrome chips */}
        {hasSocialLinks ? (
          <div className="mt-3.5 flex flex-wrap items-center gap-2">
            {safeYouTube ? (
              <a
                href={safeYouTube}
                target="_blank"
                rel="noopener noreferrer"
                className={socialChipClass}
              >
                <YouTubeIcon />
                <span>YouTube</span>
                <ExternalLink className="h-3 w-3 opacity-60" aria-hidden="true" />
              </a>
            ) : null}

            {safeTikTok ? (
              <a
                href={safeTikTok}
                target="_blank"
                rel="noopener noreferrer"
                className={socialChipClass}
              >
                <TikTokIcon />
                <span>TikTok</span>
                <ExternalLink className="h-3 w-3 opacity-60" aria-hidden="true" />
              </a>
            ) : null}

            {safeInstagram ? (
              <a
                href={safeInstagram}
                target="_blank"
                rel="noopener noreferrer"
                className={socialChipClass}
              >
                <InstagramIcon />
                <span>Instagram</span>
                <ExternalLink className="h-3 w-3 opacity-60" aria-hidden="true" />
              </a>
            ) : null}

            {discordValue ? (
              isDiscordUrl ? (
                <a
                  href={discordValue}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={socialChipClass}
                >
                  <DiscordIcon />
                  <span>Discord</span>
                  <ExternalLink className="h-3 w-3 opacity-60" aria-hidden="true" />
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => handleCopyDiscord(discordValue)}
                  className={socialChipClass}
                >
                  <DiscordIcon />
                  <span>{copiedDiscord ? 'Copied' : discordValue}</span>
                  {copiedDiscord ? (
                    <Check className="aftloz-accent-text h-3 w-3" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3 w-3 opacity-60" aria-hidden="true" />
                  )}
                </button>
              )
            ) : null}

            {robloxValue ? (
              isRobloxUrl ? (
                <a
                  href={robloxValue}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={socialChipClass}
                >
                  <RobloxIcon />
                  <span>Roblox</span>
                  <ExternalLink className="h-3 w-3 opacity-60" aria-hidden="true" />
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => handleCopyRoblox(robloxValue)}
                  className={socialChipClass}
                >
                  <RobloxIcon />
                  <span>{copiedRoblox ? 'Copied' : robloxValue}</span>
                  {copiedRoblox ? (
                    <Check className="aftloz-accent-text h-3 w-3" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3 w-3 opacity-60" aria-hidden="true" />
                  )}
                </button>
              )
            ) : null}
          </div>
        ) : null}

        {/* Editorial Inline Stats + Slim XP Strip */}
        <div className="mt-5 border-t border-zinc-200/75 pt-4 dark:border-white/[0.06]">
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400">
              <span>
                <strong className="font-mono font-bold tabular-nums text-zinc-900 dark:text-white">
                  {stats.totalPosts}
                </strong>{' '}
                {stats.totalPosts === 1 ? 'Demo' : 'Demos'}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <strong className="font-mono font-bold tabular-nums text-zinc-900 dark:text-white">
                  {stats.audioCount}
                </strong>{' '}
                Audio /{' '}
                <strong className="font-mono font-bold tabular-nums text-zinc-900 dark:text-white">
                  {stats.videoCount}
                </strong>{' '}
                Video
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <strong className="font-mono font-bold tabular-nums text-zinc-900 dark:text-white">
                  {stats.reactionTotal}
                </strong>{' '}
                {stats.reactionTotal === 1 ? 'Reaction' : 'Reactions'}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <strong className="font-mono font-bold tabular-nums text-zinc-900 dark:text-white">
                  {completedTrades}
                </strong>{' '}
                {completedTrades === 1 ? 'Trade' : 'Trades'}
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              <span className="font-mono text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400">
                {rank.nextPoints ? `${rank.points}/${rank.nextPoints} XP` : `${rank.points} XP`}
              </span>
              <div className="h-1.5 w-24 overflow-hidden rounded-full bg-zinc-200 dark:bg-white/[0.08]">
                <div
                  className="h-full rounded-full bg-[var(--aftloz-accent)] transition-[width] duration-300"
                  style={{width: `${rank.progressPct}%`}}
                />
              </div>
            </div>
          </div>
        </div>

        {isOwnProfile ? (
          <div className="mt-4">
            <OgSpotsBanner
              variant="compact"
              isSignedIn={Boolean(currentUserId)}
              userId={currentUserId}
              provider={currentProvider}
              profile={profile}
              onOpenSignIn={onRequireSignIn}
              onProfileUpdated={onProfileUpdated}
            />
          </div>
        ) : null}

        <TradeAchievements
          stats={achievementStats}
          completedCount={profile.successful_trades_count}
          displayName={getDisplayName(profile)}
        />
      </div>

      {confirmRemoveBanner && typeof document !== 'undefined'
        ? createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="remove-banner-confirm-title"
              className="fixed inset-0 z-[90] flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]"
              onClick={() => !bannerSaving && setConfirmRemoveBanner(false)}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-sm rounded-2xl border border-zinc-200/80 bg-white p-5 shadow-2xl dark:border-white/[0.1] dark:bg-[#14161B]"
              >
                <h2
                  id="remove-banner-confirm-title"
                  className="font-display text-base font-bold text-zinc-900 dark:text-white"
                >
                  Remove Banner?
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                  Your profile header will revert to the default studio gradient. You can upload a new banner anytime.
                </p>
                <div className="mt-5 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={bannerSaving}
                    onClick={() => setConfirmRemoveBanner(false)}
                    className="min-h-[38px] rounded-xl border border-zinc-200/80 bg-zinc-50 px-4 text-xs font-semibold text-zinc-700 transition-colors hover:bg-zinc-100 disabled:opacity-50 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-zinc-200 dark:hover:bg-white/[0.09]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={bannerSaving}
                    onClick={async () => {
                      await onRemoveBanner();
                      setConfirmRemoveBanner(false);
                    }}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#D16F64] px-4 text-xs font-bold text-white transition-colors hover:brightness-110 disabled:opacity-50"
                  >
                    {bannerSaving ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                    <span>{bannerSaving ? 'Removing...' : 'Remove Banner'}</span>
                  </button>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
