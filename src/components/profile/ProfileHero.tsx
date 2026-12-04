import {
  Camera,
  Check,
  Clock,
  Copy,
  Crown,
  Edit3,
  ExternalLink,
  FileAudio,
  Flame,
  Handshake,
  Loader2,
  MessageCircle,
  Radio,
  ShieldAlert,
  Sparkles,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {motion, useReducedMotion} from 'motion/react';
import {useState, type ChangeEvent, type RefObject} from 'react';
import {useToast} from '../../context/ToastContext';
import type {AchievementStats} from '../../lib/achievements';
import {getDisplayName, getHandleTag, hasDistinctDisplayName} from '../../lib/profileDisplay';
import {calculateMemberPoints, getRankInfo} from '../../lib/ranks';
import {isSafeHttpUrl} from '../../lib/validation';
import type {PairFriendshipState} from '../../services/friendService';
import type {Profile} from '../../types/database';
import {ProviderBadge} from '../layout/ProviderBadge';
import {UserAvatar} from '../layout/UserAvatar';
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
  onModerateUser?: () => void;
  onBannerSelect: (e: ChangeEvent<HTMLInputElement>) => void;
  onRemoveBanner: () => Promise<void>;
  onBannerLoadError: () => void;
  onToggleEdit: () => void;
}

function YouTubeIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 fill-current" aria-hidden="true">
      <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814ZM9.545 15.568V8.432L15.818 12l-6.273 3.568Z" />
    </svg>
  );
}

function TikTokIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 fill-current" aria-hidden="true">
      <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1v-3.5a6.37 6.37 0 0 0-.79-.05A6.34 6.34 0 0 0 3.15 15a6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.34-6.34V8.87a8.16 8.16 0 0 0 4.76 1.52v-3.4a4.85 4.85 0 0 1-1-.3Z" />
    </svg>
  );
}

function DiscordIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 fill-current" aria-hidden="true">
      <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03ZM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418Zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418Z" />
    </svg>
  );
}

function InstagramIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 fill-current" aria-hidden="true">
      <path d="M7.75 2h8.5A5.75 5.75 0 0 1 22 7.75v8.5A5.75 5.75 0 0 1 16.25 22h-8.5A5.75 5.75 0 0 1 2 16.25v-8.5A5.75 5.75 0 0 1 7.75 2Zm0 1.8A3.95 3.95 0 0 0 3.8 7.75v8.5a3.95 3.95 0 0 0 3.95 3.95h8.5a3.95 3.95 0 0 0 3.95-3.95v-8.5a3.95 3.95 0 0 0-3.95-3.95h-8.5Zm9.65 1.5a1.25 1.25 0 1 1 0 2.5 1.25 1.25 0 0 1 0-2.5ZM12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10Zm0 1.8a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4Z" />
    </svg>
  );
}

function RobloxIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 fill-current" aria-hidden="true">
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
  onModerateUser,
  onBannerSelect,
  onRemoveBanner,
  onBannerLoadError,
  onToggleEdit,
}: ProfileHeroProps) {
  const prefersReducedMotion = useReducedMotion();
  const {showError, showSuccess} = useToast();
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedDiscord, setCopiedDiscord] = useState(false);
  const [copiedRoblox, setCopiedRoblox] = useState(false);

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

  return (
    <>
      <div className="relative aspect-[3/1] w-full max-h-64 overflow-hidden bg-zinc-900">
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
              background: `radial-gradient(circle at 80% 20%, ${profile.discord_accent_color}66, transparent 60%), linear-gradient(135deg, ${profile.discord_accent_color}38 0%, #090a0f 85%)`,
            }}
          />
        ) : (
          <div className="relative h-full w-full bg-[radial-gradient(circle_at_80%_20%,var(--aftloz-accent-soft),transparent_55%),radial-gradient(circle_at_15%_85%,rgba(239,68,68,0.18),transparent_50%),linear-gradient(135deg,#151218_0%,#0A090B_65%,#141118_100%)]">
            <svg viewBox="0 0 600 160" fill="none" aria-hidden="true" className="h-full w-full opacity-25" preserveAspectRatio="xMidYMid slice">
              <path
                d="M0 80L40 40L80 80L40 120L0 80ZM120 80L160 40L200 80L160 120L120 80ZM240 80L280 40L320 80L280 120L240 80ZM360 80L400 40L440 80L400 120L360 80ZM480 80L520 40L560 80L520 120L480 80Z"
                stroke="var(--aftloz-accent)"
                strokeWidth="1.2"
              />
            </svg>
          </div>
        )}

        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-white via-transparent to-black/15 dark:from-[var(--aftloz-surface)] dark:via-black/15 dark:to-black/10" />

        {/* Always visible banner edit controls for own profile */}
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
                  onClick={() => void onRemoveBanner()}
                  disabled={saving || bannerSaving}
                  aria-label="Remove banner"
                  className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/15 bg-black/65 px-3 text-xs font-semibold text-white backdrop-blur-md hover:bg-black/85 disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Remove</span>
                </button>
              ) : null}
              <label
                htmlFor="profile-banner-input"
                aria-label={displayedBannerUrl ? 'Edit banner' : 'Upload banner'}
                className="flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border border-white/15 bg-black/70 px-3.5 text-xs font-semibold text-white backdrop-blur-md hover:bg-black/90"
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
                      ? 'Edit Banner'
                      : 'Upload Banner'}
                </span>
              </label>
            </div>
          </>
        ) : null}
      </div>

      <div className="p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex items-end gap-4">
            <UserAvatar
              username={profile.username}
              avatarUrl={profile.avatar_url}
              size="lg"
              isOwner={profile.is_owner === true}
              rankRingClass={rank.ringClass}
              className="-mt-12 h-16 w-16 ring-4 ring-white sm:h-20 sm:w-20 dark:ring-[var(--aftloz-surface)]"
            />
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
                <ProviderBadge provider={profile.provider ?? profile.auth_provider} />
                {profile.is_owner === true ? (
                  <span className="aftloz-owner-badge-rainbow inline-flex items-center gap-1 rounded-lg border px-2.5 py-0.5 text-[11px] font-extrabold tracking-wide text-amber-800 shadow-[0_0_16px_-4px_rgba(245,158,11,0.55)] dark:text-amber-300">
                    <Crown
                      className="h-3.5 w-3.5 fill-amber-400/35 text-amber-400"
                      aria-hidden="true"
                    />
                    <span>Owner</span>
                  </span>
                ) : null}
                <span
                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-extrabold ${rank.badgeClass}`}
                >
                  <span>
                    Lv.{rank.level} · {rank.title}
                  </span>
                </span>
                {(profile.streak_days ?? 0) > 0 ? (
                  <span className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 font-mono text-[11px] font-extrabold text-amber-700 dark:text-amber-300">
                    <span>🔥 {profile.streak_days}d</span>
                  </span>
                ) : null}
                {profile.crew ? (
                  <span className="aftloz-accent-soft inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-0.5 text-[11px] font-bold">
                    {profile.crew.logo_url && isSafeHttpUrl(profile.crew.logo_url) ? (
                      <img
                        src={profile.crew.logo_url}
                        alt={profile.crew.crew_name}
                        className="h-3.5 w-3.5 rounded-sm object-cover"
                      />
                    ) : (
                      <Users className="h-3 w-3" aria-hidden="true" />
                    )}
                    <span>{profile.crew.crew_name}</span>
                  </span>
                ) : null}
              </div>
              {hasDistinctDisplayName(profile) && getHandleTag(profile) ? (
                <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-xs text-zinc-500 dark:text-zinc-400">
                  <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                    {getHandleTag(profile)}
                  </span>
                </div>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <motion.button
              type="button"
              onClick={handleCopyLink}
              whileTap={prefersReducedMotion ? undefined : {scale: 0.96}}
              className={`flex min-h-[44px] items-center gap-2 rounded-xl border px-3.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                copiedLink
                  ? 'aftloz-accent-soft'
                  : 'border-zinc-200/80 bg-zinc-50 text-zinc-800 hover:bg-zinc-100 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-100 dark:hover:bg-white/[0.06]'
              }`}
            >
              {copiedLink ? <Check className="aftloz-accent-text h-4 w-4" /> : <Copy className="aftloz-accent-text h-4 w-4" />}
              <span>{copiedLink ? 'Copied!' : 'Copy Link'}</span>
            </motion.button>

            {isOwnProfile ? (
              <button
                type="button"
                onClick={onToggleEdit}
                className={`flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                  isEditing
                    ? 'border-amber-500/55 bg-amber-500/15 text-amber-700 dark:text-amber-400'
                    : 'border-zinc-200/80 bg-zinc-50 text-zinc-800 hover:bg-zinc-100 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-100 dark:hover:bg-white/[0.06]'
                }`}
              >
                {isEditing ? <X className="h-4 w-4" /> : <Edit3 className="h-4 w-4" />}
                <span>{isEditing ? 'Close' : 'Edit Profile'}</span>
              </button>
            ) : (
              <>
                {friendStatus === 'none' && onSendFriendRequest ? (
                  <button
                    type="button"
                    disabled={friendBusy}
                    onClick={() => void onSendFriendRequest()}
                    className="aftloz-accent-soft flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3.5 text-xs font-bold transition-colors hover:brightness-110 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    {friendBusy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <UserPlus className="h-4 w-4" />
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
                    className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-amber-500/45 bg-amber-500/12 px-3.5 text-xs font-bold text-amber-700 transition-colors hover:bg-[#FF4D5A]/15 hover:border-[#FF4D5A]/45 hover:text-[#FF4D5A] disabled:opacity-50 dark:text-[#FFB800] whitespace-nowrap shrink-0"
                  >
                    {friendBusy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Clock className="h-4 w-4" />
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
                        className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 text-xs font-extrabold text-white transition-all hover:brightness-110 disabled:opacity-50 whitespace-nowrap shrink-0"
                      >
                        <Check className="h-4 w-4" />
                        <span>Accept Friend</span>
                      </button>
                    ) : null}
                    {onRemoveOrDeclineFriend ? (
                      <button
                        type="button"
                        disabled={friendBusy}
                        onClick={() => void onRemoveOrDeclineFriend()}
                        className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-zinc-200 px-3 text-xs font-semibold text-zinc-600 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0"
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
                    className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-emerald-500/45 bg-emerald-500/12 px-3.5 text-xs font-bold text-emerald-700 transition-colors hover:border-[#FF4D5A]/45 hover:bg-[#FF4D5A]/12 hover:text-[#FF4D5A] disabled:opacity-50 dark:text-emerald-300 whitespace-nowrap shrink-0"
                  >
                    {friendBusy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <UserCheck className="h-4 w-4" />
                    )}
                    <span>Friends ✓</span>
                  </button>
                ) : null}

                {onOpenDM ? (
                  <button
                    type="button"
                    onClick={onOpenDM}
                    className="aftloz-accent-bg flex min-h-[44px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-extrabold shadow-md transition-all hover:brightness-110 whitespace-nowrap shrink-0"
                  >
                    <MessageCircle className="h-4 w-4" />
                    <span>Message</span>
                  </button>
                ) : null}

                {isViewerOwner && !profile.is_owner && onModerateUser ? (
                  <button
                    type="button"
                    onClick={onModerateUser}
                    className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#FF4D5A]/50 bg-[#FF4D5A]/12 px-3.5 text-xs font-extrabold text-rose-600 transition-colors hover:bg-[#FF4D5A]/20 dark:text-[#FF4D5A] whitespace-nowrap shrink-0"
                  >
                    <ShieldAlert className="h-4 w-4" />
                    <span>Moderate</span>
                  </button>
                ) : null}
              </>
            )}
          </div>
        </div>

        {profile.bio ? (
          <p className="mt-4 max-w-2xl whitespace-pre-line text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
            {profile.bio}
          </p>
        ) : isOwnProfile ? (
          <p className="mt-4 text-xs text-zinc-400 dark:text-zinc-500">No bio yet.</p>
        ) : null}

        {hasSocialLinks ? (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {safeYouTube ? (
              <a
                href={safeYouTube}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#FF4D5A]/35 bg-[#FF4D5A]/12 px-3.5 text-xs font-bold text-rose-600 shadow-[0_0_16px_-6px_rgba(255,77,90,0.4)] hover:bg-[#FF4D5A]/20 dark:text-rose-300 whitespace-nowrap"
              >
                <YouTubeIcon />
                <span>YouTube</span>
                <ExternalLink className="h-3.5 w-3.5 opacity-75" aria-hidden="true" />
              </a>
            ) : null}

            {safeTikTok ? (
              <a
                href={safeTikTok}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#00F0FF]/40 bg-[#00F0FF]/12 px-3.5 text-xs font-bold text-cyan-700 shadow-[0_0_16px_-6px_rgba(0,240,255,0.45)] hover:bg-[#00F0FF]/20 dark:text-[#00F0FF] whitespace-nowrap"
              >
                <TikTokIcon />
                <span>TikTok</span>
                <ExternalLink className="h-3.5 w-3.5 opacity-75" aria-hidden="true" />
              </a>
            ) : null}

            {safeInstagram ? (
              <a
                href={safeInstagram}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#E1306C]/40 bg-[#E1306C]/12 px-3.5 text-xs font-bold text-pink-700 shadow-[0_0_16px_-6px_rgba(225,48,108,0.45)] hover:bg-[#E1306C]/20 dark:text-pink-300 whitespace-nowrap"
              >
                <InstagramIcon />
                <span>Instagram</span>
                <ExternalLink className="h-3.5 w-3.5 opacity-75" aria-hidden="true" />
              </a>
            ) : null}

            {discordValue ? (
              isDiscordUrl ? (
                <a
                  href={discordValue}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#5865F2]/45 bg-[#5865F2]/15 px-3.5 text-xs font-bold text-[#4752C4] shadow-[0_0_16px_-6px_rgba(88,101,242,0.5)] hover:bg-[#5865F2]/25 dark:text-[#9AA4FF] whitespace-nowrap"
                >
                  <DiscordIcon />
                  <span>Discord</span>
                  <ExternalLink className="h-3.5 w-3.5 opacity-75" aria-hidden="true" />
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => handleCopyDiscord(discordValue)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#5865F2]/45 bg-[#5865F2]/15 px-3.5 text-xs font-bold text-[#4752C4] shadow-[0_0_16px_-6px_rgba(88,101,242,0.5)] hover:bg-[#5865F2]/25 dark:text-[#9AA4FF] whitespace-nowrap"
                >
                  <DiscordIcon />
                  <span>{copiedDiscord ? 'Copied!' : discordValue}</span>
                  {copiedDiscord ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5 opacity-75" aria-hidden="true" />}
                </button>
              )
            ) : null}

            {robloxValue ? (
              isRobloxUrl ? (
                <a
                  href={robloxValue}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/12 px-3.5 text-xs font-bold text-emerald-700 shadow-[0_0_16px_-6px_rgba(16,185,129,0.45)] hover:bg-emerald-500/20 dark:text-emerald-300 whitespace-nowrap"
                >
                  <RobloxIcon />
                  <span>Roblox</span>
                  <ExternalLink className="h-3.5 w-3.5 opacity-75" aria-hidden="true" />
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => handleCopyRoblox(robloxValue)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/12 px-3.5 text-xs font-bold text-emerald-700 shadow-[0_0_16px_-6px_rgba(16,185,129,0.45)] hover:bg-emerald-500/20 dark:text-emerald-300 whitespace-nowrap"
                >
                  <RobloxIcon />
                  <span>{copiedRoblox ? 'Copied!' : robloxValue}</span>
                  {copiedRoblox ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5 opacity-75" aria-hidden="true" />}
                </button>
              )
            ) : null}
          </div>
        ) : null}

        {/* Compact Rank XP Progress */}
        <div className="mt-5 rounded-xl border border-zinc-200/80 bg-zinc-50/70 px-3.5 py-2.5 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)]">
          <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
            <span className="text-zinc-700 dark:text-zinc-200">
              Lv.{rank.level} {rank.title}
            </span>
            <span className="font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
              {rank.nextPoints ? `${rank.points} / ${rank.nextPoints} XP` : `${rank.points} XP (Max)`}
            </span>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-white/[0.08]">
            <div
              className="h-full rounded-full bg-[var(--aftloz-accent)] transition-all duration-300"
              style={{
                width: `${rank.progressPct}%`,
                boxShadow: `0 0 10px ${rank.glowColor}`,
              }}
            />
          </div>
        </div>

        {/* Icon-first profile statistics — Ultimate Owner Sovereign Showcase */}
        {profile.is_owner === true ? (
          <div className="aftloz-owner-aura aftloz-owner-aura-box mt-4">
            <div className="rounded-[14px] bg-[#0B0A0E] p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-amber-500/20 pb-3">
                <div className="flex items-center gap-3">
                  <div className="aftloz-owner-aura shrink-0">
                    <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#110F16]">
                      <Crown
                        className="h-4 w-4 fill-amber-400/35 text-amber-300"
                        aria-hidden="true"
                      />
                    </div>
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="aftloz-owner-rainbow font-display text-sm font-black uppercase tracking-[0.14em]">
                        King of Kings
                      </span>
                      <Sparkles
                        className="h-3.5 w-3.5 text-amber-300"
                        aria-hidden="true"
                      />
                    </div>
                    <p className="text-[11px] font-semibold text-zinc-400">
                      Sovereign Creator Stats
                    </p>
                  </div>
                </div>

                <span className="aftloz-owner-badge-rainbow inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-[10px] font-extrabold uppercase tracking-wider text-amber-200">
                  <Crown className="h-3 w-3 text-amber-300" aria-hidden="true" />
                  <span>Lv.{rank.level} · {rank.title}</span>
                </span>
              </div>

              <div className="mt-3.5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-amber-500/25 bg-[#121017]/90 p-3 shadow-[inset_0_1px_0_rgba(251,191,36,0.08)]">
                  <div className="flex items-center gap-2 text-amber-300">
                    <Radio className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-zinc-400">
                      Total Demos
                    </span>
                  </div>
                  <p className="aftloz-owner-rainbow mt-1.5 font-mono text-2xl font-extrabold tabular-nums">
                    {stats.totalPosts}
                  </p>
                </div>

                <div className="rounded-xl border border-amber-500/25 bg-[#121017]/90 p-3 shadow-[inset_0_1px_0_rgba(251,191,36,0.08)]">
                  <div className="flex items-center gap-2 text-amber-300">
                    <FileAudio className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-zinc-400">
                      Audio / Video
                    </span>
                  </div>
                  <p className="aftloz-owner-rainbow mt-1.5 font-mono text-2xl font-extrabold tabular-nums">
                    {stats.audioCount} / {stats.videoCount}
                  </p>
                </div>

                <div className="rounded-xl border border-amber-500/25 bg-[#121017]/90 p-3 shadow-[inset_0_1px_0_rgba(251,191,36,0.08)]">
                  <div className="flex items-center gap-2 text-rose-400">
                    <Flame className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-zinc-400">
                      Reactions
                    </span>
                  </div>
                  <p className="aftloz-owner-rainbow mt-1.5 font-mono text-2xl font-extrabold tabular-nums">
                    {stats.reactionTotal}
                  </p>
                </div>

                <div className="rounded-xl border border-amber-500/25 bg-[#121017]/90 p-3 shadow-[inset_0_1px_0_rgba(251,191,36,0.08)]">
                  <div className="flex items-center gap-2 text-emerald-300">
                    <Handshake className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-zinc-400">
                      Completed Trades
                    </span>
                  </div>
                  <p className="aftloz-owner-rainbow mt-1.5 font-mono text-2xl font-extrabold tabular-nums">
                    {profile.successful_trades_count ?? 0}
                  </p>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-3 grid grid-cols-3 gap-3 border-t border-zinc-200/80 pt-4 dark:border-white/[0.07]">
            <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)]">
              <div className="aftloz-accent-text flex items-center gap-2">
                <Radio className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Total Demos
                </span>
              </div>
              <p className="mt-1.5 font-mono text-xl font-extrabold tabular-nums text-zinc-900 dark:text-white">
                {stats.totalPosts}
              </p>
            </div>

            <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)]">
              <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400">
                <FileAudio className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Audio / Video
                </span>
              </div>
              <p className="mt-1.5 font-mono text-xl font-extrabold tabular-nums text-zinc-900 dark:text-white">
                {stats.audioCount} / {stats.videoCount}
              </p>
            </div>

            <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)]">
              <div className="flex items-center gap-2 text-rose-500 dark:text-[#FF4D5A]">
                <Flame className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Reactions
                </span>
              </div>
              <p className="mt-1.5 font-mono text-xl font-extrabold tabular-nums text-zinc-900 dark:text-white">
                {stats.reactionTotal}
              </p>
            </div>
          </div>
        )}

        <TradeAchievements
          stats={achievementStats}
          completedCount={profile.successful_trades_count}
          displayName={getDisplayName(profile)}
        />
      </div>
    </>
  );
}
