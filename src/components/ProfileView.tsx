import type {User} from '@supabase/supabase-js';
import {
  Camera,
  Check,
  Copy,
  Edit3,
  ExternalLink,
  FileAudio,
  FileVideo,
  LogOut,
  Moon,
  Save,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import {motion, useReducedMotion} from 'motion/react';
import {useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent} from 'react';
import {useTheme} from '../context/ThemeContext';
import {useToast} from '../context/ToastContext';
import {
  discordFieldSchema,
  isSafeHttpUrl,
  profileUpdateSchema,
  tiktokFieldSchema,
  usernameSchema,
  youtubeFieldSchema,
} from '../lib/validation';
import {authService} from '../services/authService';
import {uploadService} from '../services/uploadService';
import type {
  MediaType,
  Profile,
  ReactionEmoji,
  TrackWithDetails,
} from '../types/database';
import {TrackCard} from './TrackCard';
import {UserAvatar} from './UserAvatar';

interface ProfileViewProps {
  profile: Profile;
  tracks: TrackWithDetails[];
  loadingTracks?: boolean;
  currentUser: User | null;
  isOwnProfile: boolean;
  onProfileUpdated?: (profile: Profile) => void;
  onSignOut?: () => Promise<void>;
  onToggleReaction: (trackId: string, emoji: ReactionEmoji) => Promise<void>;
  onAddComment: (
    trackId: string,
    body: string,
    replyTarget?: {parentId: string; username: string} | null,
  ) => Promise<void>;
  onDeleteComment: (trackId: string, commentId: string) => Promise<void>;
  onDeleteTrack: (trackId: string) => Promise<void>;
  onNavigateToProfile?: (username: string) => void;
  onRequireSignIn?: (reason: string) => void;
}

function YouTubeBadgeIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 fill-current" aria-hidden="true">
      <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814ZM9.545 15.568V8.432L15.818 12l-6.273 3.568Z" />
    </svg>
  );
}

function TikTokBadgeIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 fill-current" aria-hidden="true">
      <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1v-3.5a6.37 6.37 0 0 0-.79-.05A6.34 6.34 0 0 0 3.15 15a6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.34-6.34V8.87a8.16 8.16 0 0 0 4.76 1.52v-3.4a4.85 4.85 0 0 1-1-.3Z" />
    </svg>
  );
}

function DiscordBadgeIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 fill-current" aria-hidden="true">
      <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03ZM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418Zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418Z" />
    </svg>
  );
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  }
}

export function ProfileView({
  profile,
  tracks,
  loadingTracks = false,
  currentUser,
  isOwnProfile,
  onProfileUpdated,
  onSignOut,
  onToggleReaction,
  onAddComment,
  onDeleteComment,
  onDeleteTrack,
  onNavigateToProfile,
  onRequireSignIn,
}: ProfileViewProps) {
  const prefersReducedMotion = useReducedMotion();
  const {theme, toggleTheme} = useTheme();
  const {showError, showSuccess} = useToast();
  const bannerInputRef = useRef<HTMLInputElement | null>(null);

  const [showcaseTab, setShowcaseTab] = useState<MediaType>('audio');
  const [isEditing, setIsEditing] = useState(false);
  const [copiedProfileLink, setCopiedProfileLink] = useState(false);
  const [copiedDiscord, setCopiedDiscord] = useState(false);

  const [username, setUsername] = useState(profile.username ?? '');
  const [bio, setBio] = useState(profile.bio ?? '');
  const [youtubeUrl, setYoutubeUrl] = useState(profile.youtube_url ?? '');
  const [tiktokUrl, setTiktokUrl] = useState(profile.tiktok_url ?? '');
  const [discordHandle, setDiscordHandle] = useState(profile.discord_handle ?? '');

  const [fieldErrors, setFieldErrors] = useState<{
    username?: string;
    youtubeUrl?: string;
    tiktokUrl?: string;
    discordHandle?: string;
  }>({});

  const [bannerFile, setBannerFile] = useState<File | null>(null);
  const [bannerPreviewUrl, setBannerPreviewUrl] = useState<string | null>(null);
  const [removeBanner, setRemoveBanner] = useState(false);
  const [bannerImgFailed, setBannerImgFailed] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);

  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    setUsername(profile.username ?? '');
    setBio(profile.bio ?? '');
    setYoutubeUrl(profile.youtube_url ?? '');
    setTiktokUrl(profile.tiktok_url ?? '');
    setDiscordHandle(profile.discord_handle ?? '');
    setFieldErrors({});
  }, [profile]);

  useEffect(() => {
    return () => {
      if (bannerPreviewUrl) {
        URL.revokeObjectURL(bannerPreviewUrl);
      }
    };
  }, [bannerPreviewUrl]);

  const savedBannerUrl = isSafeHttpUrl(profile.banner_url)
    ? profile.banner_url
    : null;
  const displayedBannerUrl = removeBanner
    ? null
    : bannerPreviewUrl ?? (!bannerImgFailed ? savedBannerUrl : null);

  const shareableUrl = profile.username
    ? `${window.location.origin}/${profile.username}`
    : window.location.origin;

  const stats = useMemo(() => {
    let audioCount = 0;
    let videoCount = 0;
    let reactionTotal = 0;
    for (const t of tracks) {
      if (t.media_type === 'video') videoCount += 1;
      else audioCount += 1;
      reactionTotal += t.reactions.reduce((acc, r) => acc + r.count, 0);
    }
    return {
      totalPosts: tracks.length,
      audioCount,
      videoCount,
      reactionTotal,
    };
  }, [tracks]);

  const displayedTracks = useMemo(
    () => tracks.filter((t) => t.media_type === showcaseTab),
    [tracks, showcaseTab],
  );

  const handleCopyProfileLink = async () => {
    const ok = await copyTextToClipboard(shareableUrl);
    if (ok) {
      setCopiedProfileLink(true);
      showSuccess('Link copied', shareableUrl);
      window.setTimeout(() => setCopiedProfileLink(false), 2200);
    } else {
      showError('Copy failed', 'Could not access clipboard.');
    }
  };

  const handleCopyDiscord = async (handle: string) => {
    const ok = await copyTextToClipboard(handle);
    if (ok) {
      setCopiedDiscord(true);
      showSuccess('Discord copied', handle);
      window.setTimeout(() => setCopiedDiscord(false), 2200);
    }
  };

  const handleBannerSelect = (e: ChangeEvent<HTMLInputElement>) => {
    setFormError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    const validation = uploadService.validateImageFile(file);
    if (!validation.valid) {
      setFormError(validation.error);
      showError('Invalid banner', validation.error);
      return;
    }

    if (bannerPreviewUrl) {
      URL.revokeObjectURL(bannerPreviewUrl);
    }

    setBannerFile(file);
    setBannerPreviewUrl(URL.createObjectURL(file));
    setRemoveBanner(false);
    setBannerImgFailed(false);
  };

  const handleRemoveBanner = () => {
    if (bannerPreviewUrl) {
      URL.revokeObjectURL(bannerPreviewUrl);
      setBannerPreviewUrl(null);
    }
    setBannerFile(null);
    setRemoveBanner(true);
    if (bannerInputRef.current) {
      bannerInputRef.current.value = '';
    }
  };

  const validateSingleField = (
    field: 'username' | 'youtubeUrl' | 'tiktokUrl' | 'discordHandle',
    value: string,
  ) => {
    let error: string | undefined;
    if (field === 'username') {
      const res = usernameSchema.safeParse(value);
      if (!res.success) error = res.error.issues[0]?.message;
    } else if (field === 'youtubeUrl') {
      const res = youtubeFieldSchema.safeParse(value);
      if (!res.success) error = res.error.issues[0]?.message;
    } else if (field === 'tiktokUrl') {
      const res = tiktokFieldSchema.safeParse(value);
      if (!res.success) error = res.error.issues[0]?.message;
    } else if (field === 'discordHandle') {
      const res = discordFieldSchema.safeParse(value);
      if (!res.success) error = res.error.issues[0]?.message;
    }

    setFieldErrors((prev) => ({...prev, [field]: error}));
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUser || !isOwnProfile) return;
    setFormError(null);

    const parsed = profileUpdateSchema.safeParse({
      username,
      bio,
      youtubeUrl,
      tiktokUrl,
      discordHandle,
    });

    if (!parsed.success) {
      const nextFieldErrors: {
        username?: string;
        youtubeUrl?: string;
        tiktokUrl?: string;
        discordHandle?: string;
      } = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (
          key === 'username' ||
          key === 'youtubeUrl' ||
          key === 'tiktokUrl' ||
          key === 'discordHandle'
        ) {
          if (!nextFieldErrors[key]) {
            nextFieldErrors[key] = issue.message;
          }
        }
      }
      setFieldErrors(nextFieldErrors);
      const msg = parsed.error.issues[0]?.message ?? 'Check your profile fields.';
      setFormError(msg);
      return;
    }

    setSaving(true);
    try {
      let nextBannerUrl: string | null | undefined = undefined;

      if (bannerFile) {
        setUploadProgress(5);
        const signed = await uploadService.fetchSignedUploadPayload();
        const uploaded = await uploadService.uploadMediaToCloudinary(
          bannerFile,
          signed,
          (pct) => setUploadProgress(pct),
        );
        nextBannerUrl = uploaded.secure_url;
      } else if (removeBanner) {
        nextBannerUrl = null;
      }

      const updated = await authService.upsertProfile(currentUser, {
        username: parsed.data.username,
        bio: parsed.data.bio,
        bannerUrl: nextBannerUrl,
        youtubeUrl: parsed.data.youtubeUrl ?? '',
        tiktokUrl: parsed.data.tiktokUrl ?? '',
        discordHandle: parsed.data.discordHandle ?? '',
      });

      if (bannerPreviewUrl) {
        URL.revokeObjectURL(bannerPreviewUrl);
        setBannerPreviewUrl(null);
      }
      setBannerFile(null);
      setRemoveBanner(false);
      setUploadProgress(null);
      setFieldErrors({});
      setIsEditing(false);

      onProfileUpdated?.(updated);
      showSuccess('Profile saved', `@${updated.username}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not save profile.';
      setFormError(msg);
      showError('Update failed', msg);
      setUploadProgress(null);
    } finally {
      setSaving(false);
    }
  };

  const handleSignOutClick = async () => {
    if (!onSignOut) return;
    setSigningOut(true);
    try {
      await onSignOut();
    } catch (err) {
      showError('Sign out failed', err);
      setSigningOut(false);
    }
  };

  const safeYouTubeLink = isSafeHttpUrl(profile.youtube_url)
    ? profile.youtube_url!
    : null;
  const safeTikTokLink = isSafeHttpUrl(profile.tiktok_url)
    ? profile.tiktok_url!
    : null;
  const discordValue = profile.discord_handle?.trim() || null;
  const isDiscordInviteUrl = discordValue ? isSafeHttpUrl(discordValue) : false;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Hero Profile Card */}
      <motion.section
        initial={prefersReducedMotion ? false : {opacity: 0, y: 10}}
        animate={{opacity: 1, y: 0}}
        transition={{duration: 0.25, ease: [0.16, 1, 0.3, 1]}}
        className="overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-[#14181F]"
      >
        {/* Banner */}
        <div className="relative h-40 w-full overflow-hidden bg-zinc-900 sm:h-52">
          {displayedBannerUrl ? (
            <img
              src={displayedBannerUrl}
              alt={`@${profile.username ?? 'member'} banner`}
              referrerPolicy="no-referrer"
              onError={() => setBannerImgFailed(true)}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="relative h-full w-full bg-[radial-gradient(circle_at_80%_20%,rgba(20,184,166,0.3),transparent_55%),radial-gradient(circle_at_15%_85%,rgba(245,158,11,0.22),transparent_50%),linear-gradient(135deg,#121922_0%,#0B0D10_65%,#141A21_100%)]">
              <svg
                viewBox="0 0 600 160"
                fill="none"
                aria-hidden="true"
                className="h-full w-full opacity-25"
                preserveAspectRatio="xMidYMid slice"
              >
                <path
                  d="M0 80L40 40L80 80L40 120L0 80ZM120 80L160 40L200 80L160 120L120 80ZM240 80L280 40L320 80L280 120L240 80ZM360 80L400 40L440 80L400 120L360 80ZM480 80L520 40L560 80L520 120L480 80Z"
                  stroke="#14B8A6"
                  strokeWidth="1.2"
                />
              </svg>
            </div>
          )}

          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent" />

          {isOwnProfile && isEditing ? (
            <>
              <input
                ref={bannerInputRef}
                id="profile-banner-input"
                type="file"
                accept=".jpg,.jpeg,.png,.webp,.gif,image/*"
                disabled={saving}
                onChange={handleBannerSelect}
                className="sr-only"
              />
              <div className="absolute right-3 top-3 flex items-center gap-2">
                {(displayedBannerUrl || bannerFile) && (
                  <button
                    type="button"
                    onClick={handleRemoveBanner}
                    disabled={saving}
                    aria-label="Remove banner"
                    className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/15 bg-black/65 px-3 text-xs font-semibold text-white backdrop-blur-md transition-colors hover:bg-black/85 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Remove</span>
                  </button>
                )}

                <label
                  htmlFor="profile-banner-input"
                  className="flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border border-white/15 bg-black/65 px-3.5 text-xs font-semibold text-white backdrop-blur-md transition-colors hover:bg-black/85"
                >
                  <Camera className="h-3.5 w-3.5 text-teal-400" />
                  <span>{displayedBannerUrl ? 'Change Banner' : 'Upload Banner'}</span>
                </label>
              </div>
            </>
          ) : null}

          {bannerFile ? (
            <span className="absolute bottom-3 left-3 rounded-lg bg-black/75 px-2.5 py-1 text-[11px] font-medium text-teal-300 backdrop-blur-md">
              Preview — save to apply
            </span>
          ) : null}
        </div>

        {/* Identity & Actions */}
        <div className="p-5 sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex items-end gap-4">
              <UserAvatar
                username={profile.username}
                avatarUrl={profile.avatar_url}
                size="lg"
                className="-mt-12 h-16 w-16 ring-4 ring-white sm:h-20 sm:w-20 dark:ring-[#14181F]"
              />
              <div className="min-w-0">
                <h1 className="truncate font-display text-2xl font-extrabold tracking-tight text-zinc-900 dark:text-white">
                  @{profile.username ?? 'member'}
                </h1>
                {profile.username ? (
                  <p className="mt-0.5 truncate font-mono text-xs text-zinc-500 dark:text-zinc-400">
                    /{profile.username}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <motion.button
                type="button"
                onClick={handleCopyProfileLink}
                whileTap={prefersReducedMotion ? undefined : {scale: 0.96}}
                className={`flex min-h-[44px] items-center gap-2 rounded-xl border px-3.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                  copiedProfileLink
                    ? 'border-teal-500/60 bg-teal-500/15 text-teal-700 dark:text-teal-300'
                    : 'border-zinc-200 bg-zinc-50 text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-[#0B0D10] dark:text-zinc-100 dark:hover:bg-zinc-800'
                }`}
              >
                {copiedProfileLink ? (
                  <>
                    <Check className="h-4 w-4 text-teal-500" />
                    <span>Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4 text-teal-500" />
                    <span>Copy Link</span>
                  </>
                )}
              </motion.button>

              {isOwnProfile ? (
                <>
                  <button
                    type="button"
                    onClick={() => setIsEditing((prev) => !prev)}
                    className={`flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                      isEditing
                        ? 'border-amber-500/50 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        : 'border-zinc-200 bg-zinc-50 text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-[#0B0D10] dark:text-zinc-100 dark:hover:bg-zinc-800'
                    }`}
                  >
                    {isEditing ? (
                      <>
                        <X className="h-4 w-4" />
                        <span>Close</span>
                      </>
                    ) : (
                      <>
                        <Edit3 className="h-4 w-4" />
                        <span>Edit Profile</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={toggleTheme}
                    aria-label={
                      theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
                    }
                    className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:bg-[#0B0D10] dark:text-zinc-300 dark:hover:bg-zinc-800"
                  >
                    {theme === 'dark' ? (
                      <Sun className="h-4 w-4 text-amber-400" />
                    ) : (
                      <Moon className="h-4 w-4 text-teal-600" />
                    )}
                  </button>
                </>
              ) : null}
            </div>
          </div>

          {/* Bio */}
          {profile.bio ? (
            <p className="mt-4 max-w-2xl whitespace-pre-line text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
              {profile.bio}
            </p>
          ) : isOwnProfile ? (
            <p className="mt-4 text-xs text-zinc-400 dark:text-zinc-500">
              No bio yet.
            </p>
          ) : null}

          {/* Social Links (STRICTLY YouTube, Discord & TikTok ONLY) */}
          {safeYouTubeLink || safeTikTokLink || discordValue ? (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {safeYouTubeLink ? (
                <a
                  href={safeYouTubeLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 text-xs font-bold text-rose-600 transition-colors hover:bg-rose-500/20 dark:text-rose-300"
                >
                  <YouTubeBadgeIcon />
                  <span>YouTube</span>
                  <ExternalLink className="h-3.5 w-3.5 opacity-75" aria-hidden="true" />
                </a>
              ) : null}

              {safeTikTokLink ? (
                <a
                  href={safeTikTokLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-3.5 text-xs font-bold text-cyan-700 transition-colors hover:bg-cyan-500/20 dark:text-cyan-300"
                >
                  <TikTokBadgeIcon />
                  <span>TikTok</span>
                  <ExternalLink className="h-3.5 w-3.5 opacity-75" aria-hidden="true" />
                </a>
              ) : null}

              {discordValue ? (
                isDiscordInviteUrl ? (
                  <a
                    href={discordValue}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#5865F2]/40 bg-[#5865F2]/15 px-3.5 text-xs font-bold text-[#4752C4] transition-colors hover:bg-[#5865F2]/25 dark:text-[#9AA4FF]"
                  >
                    <DiscordBadgeIcon />
                    <span>Discord</span>
                    <ExternalLink className="h-3.5 w-3.5 opacity-75" aria-hidden="true" />
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleCopyDiscord(discordValue)}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#5865F2]/40 bg-[#5865F2]/15 px-3.5 text-xs font-bold text-[#4752C4] transition-colors hover:bg-[#5865F2]/25 dark:text-[#9AA4FF]"
                  >
                    <DiscordBadgeIcon />
                    <span>{copiedDiscord ? 'Copied!' : discordValue}</span>
                    {copiedDiscord ? (
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3.5 w-3.5 opacity-75" aria-hidden="true" />
                    )}
                  </button>
                )
              ) : null}
            </div>
          ) : null}

          {/* Quick Stats Row */}
          <div className="mt-5 grid grid-cols-3 gap-3 border-t border-zinc-200 pt-4 dark:border-zinc-800">
            <div>
              <p className="font-mono text-lg font-bold tabular-nums text-zinc-900 dark:text-white">
                {stats.totalPosts}
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Total Tradez
              </p>
            </div>
            <div>
              <p className="font-mono text-lg font-bold tabular-nums text-zinc-900 dark:text-white">
                {stats.audioCount} / {stats.videoCount}
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Audio / Video
              </p>
            </div>
            <div>
              <p className="font-mono text-lg font-bold tabular-nums text-zinc-900 dark:text-white">
                {stats.reactionTotal}
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Reactions
              </p>
            </div>
          </div>

          {/* Owner Inline Profile Editor */}
          {isOwnProfile && isEditing ? (
            <form
              onSubmit={handleSave}
              className="mt-6 space-y-4 border-t border-zinc-200 pt-5 dark:border-zinc-800"
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="profile-username"
                    className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
                  >
                    Handle
                  </label>
                  <div className="mt-1.5 flex min-h-[44px] items-center overflow-hidden rounded-xl border border-zinc-200 bg-zinc-50 focus-within:border-teal-500 dark:border-zinc-800 dark:bg-[#0B0D10]">
                    <span className="pl-3.5 text-sm font-semibold text-zinc-400">@</span>
                    <input
                      id="profile-username"
                      type="text"
                      maxLength={20}
                      value={username}
                      onChange={(e) => {
                        setUsername(e.target.value);
                        if (fieldErrors.username) validateSingleField('username', e.target.value);
                        if (formError) setFormError(null);
                      }}
                      onBlur={() => validateSingleField('username', username)}
                      className="h-full w-full bg-transparent px-2 py-2.5 text-sm text-zinc-900 focus:outline-none dark:text-zinc-100"
                    />
                  </div>
                  {fieldErrors.username ? (
                    <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                      {fieldErrors.username}
                    </p>
                  ) : (
                    <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                      3–20 chars: letters, numbers, _, ., -
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="profile-bio"
                    className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
                  >
                    Bio
                  </label>
                  <textarea
                    id="profile-bio"
                    rows={2}
                    maxLength={280}
                    value={bio}
                    onChange={(e) => {
                      setBio(e.target.value);
                      if (formError) setFormError(null);
                    }}
                    placeholder="Your sound, island, or crew..."
                    className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-teal-500 focus:outline-none dark:border-zinc-800 dark:bg-[#0B0D10] dark:text-zinc-100 dark:placeholder:text-zinc-500"
                  />
                </div>
              </div>

              {/* Strictly 3 Social Platforms Only: YouTube, TikTok, Discord */}
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="profile-youtube"
                    className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
                  >
                    YouTube (optional)
                  </label>
                  <input
                    id="profile-youtube"
                    type="text"
                    maxLength={160}
                    value={youtubeUrl}
                    onChange={(e) => {
                      setYoutubeUrl(e.target.value);
                      if (fieldErrors.youtubeUrl) validateSingleField('youtubeUrl', e.target.value);
                      if (formError) setFormError(null);
                    }}
                    onBlur={() => validateSingleField('youtubeUrl', youtubeUrl)}
                    placeholder="youtube.com/@name or @name"
                    className={`mt-1.5 min-h-[44px] w-full rounded-xl border bg-zinc-50 px-3.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:bg-[#0B0D10] dark:text-zinc-100 dark:placeholder:text-zinc-500 ${
                      fieldErrors.youtubeUrl
                        ? 'border-rose-500/60 focus:border-rose-500'
                        : 'border-zinc-200 focus:border-teal-500 dark:border-zinc-800'
                    }`}
                  />
                  {fieldErrors.youtubeUrl ? (
                    <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                      {fieldErrors.youtubeUrl}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label
                    htmlFor="profile-tiktok"
                    className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
                  >
                    TikTok (optional)
                  </label>
                  <input
                    id="profile-tiktok"
                    type="text"
                    maxLength={160}
                    value={tiktokUrl}
                    onChange={(e) => {
                      setTiktokUrl(e.target.value);
                      if (fieldErrors.tiktokUrl) validateSingleField('tiktokUrl', e.target.value);
                      if (formError) setFormError(null);
                    }}
                    onBlur={() => validateSingleField('tiktokUrl', tiktokUrl)}
                    placeholder="tiktok.com/@name or @name"
                    className={`mt-1.5 min-h-[44px] w-full rounded-xl border bg-zinc-50 px-3.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:bg-[#0B0D10] dark:text-zinc-100 dark:placeholder:text-zinc-500 ${
                      fieldErrors.tiktokUrl
                        ? 'border-rose-500/60 focus:border-rose-500'
                        : 'border-zinc-200 focus:border-teal-500 dark:border-zinc-800'
                    }`}
                  />
                  {fieldErrors.tiktokUrl ? (
                    <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                      {fieldErrors.tiktokUrl}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label
                    htmlFor="profile-discord"
                    className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
                  >
                    Discord (optional)
                  </label>
                  <input
                    id="profile-discord"
                    type="text"
                    maxLength={120}
                    value={discordHandle}
                    onChange={(e) => {
                      setDiscordHandle(e.target.value);
                      if (fieldErrors.discordHandle) validateSingleField('discordHandle', e.target.value);
                      if (formError) setFormError(null);
                    }}
                    onBlur={() => validateSingleField('discordHandle', discordHandle)}
                    placeholder="username or discord.gg/..."
                    className={`mt-1.5 min-h-[44px] w-full rounded-xl border bg-zinc-50 px-3.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:bg-[#0B0D10] dark:text-zinc-100 dark:placeholder:text-zinc-500 ${
                      fieldErrors.discordHandle
                        ? 'border-rose-500/60 focus:border-rose-500'
                        : 'border-zinc-200 focus:border-teal-500 dark:border-zinc-800'
                    }`}
                  />
                  {fieldErrors.discordHandle ? (
                    <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                      {fieldErrors.discordHandle}
                    </p>
                  ) : null}
                </div>
              </div>

              {uploadProgress !== null ? (
                <div className="rounded-xl border border-teal-500/30 bg-teal-500/5 p-3">
                  <div className="flex items-center justify-between text-xs font-medium text-zinc-800 dark:text-zinc-200">
                    <span>Uploading banner...</span>
                    <span className="font-mono tabular-nums">{uploadProgress}%</span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                    <div
                      className="h-full bg-teal-500 transition-[width] duration-150"
                      style={{width: `${uploadProgress}%`}}
                    />
                  </div>
                </div>
              ) : null}

              {formError ? (
                <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-600 dark:text-rose-300">
                  {formError}
                </p>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                {onSignOut ? (
                  <button
                    type="button"
                    onClick={handleSignOutClick}
                    disabled={signingOut}
                    className="flex min-h-[44px] items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-500/20 disabled:opacity-50 dark:text-rose-300"
                  >
                    <LogOut className="h-4 w-4" />
                    <span>{signingOut ? 'Signing out...' : 'Sign Out'}</span>
                  </button>
                ) : (
                  <span />
                )}

                <button
                  type="submit"
                  disabled={saving}
                  className="flex min-h-[44px] items-center gap-2 rounded-xl bg-teal-500 px-5 text-sm font-bold text-zinc-950 transition-colors hover:bg-teal-400 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Save className="h-4 w-4" />
                  <span>{saving ? 'Saving...' : 'Save'}</span>
                </button>
              </div>
            </form>
          ) : null}
        </div>
      </motion.section>

      {/* Creator Showcase Tabs */}
      <section aria-label="Creator drops" className="space-y-4">
        <div
          role="tablist"
          aria-label="Profile media categories"
          className="grid grid-cols-2 gap-1.5 rounded-2xl border border-zinc-200 bg-zinc-100 p-1.5 dark:border-zinc-800 dark:bg-[#14181F]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={showcaseTab === 'audio'}
            onClick={() => setShowcaseTab('audio')}
            className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-3 text-xs font-bold transition-all whitespace-nowrap sm:text-sm ${
              showcaseTab === 'audio'
                ? 'bg-white text-zinc-900 shadow-sm dark:bg-[#1E2530] dark:text-white'
                : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
            }`}
          >
            <FileAudio className="h-4 w-4 shrink-0 text-teal-500" aria-hidden="true" />
            <span>Audio Demo Trades</span>
            <span className="font-mono text-[11px] tabular-nums opacity-70">
              ({stats.audioCount})
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={showcaseTab === 'video'}
            onClick={() => setShowcaseTab('video')}
            className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-3 text-xs font-bold transition-all whitespace-nowrap sm:text-sm ${
              showcaseTab === 'video'
                ? 'bg-white text-zinc-900 shadow-sm dark:bg-[#1E2530] dark:text-white'
                : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
            }`}
          >
            <FileVideo className="h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
            <span>Video Demo Snippets</span>
            <span className="font-mono text-[11px] tabular-nums opacity-70">
              ({stats.videoCount})
            </span>
          </button>
        </div>

        {loadingTracks ? (
          <div className="animate-pulse rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-[#14181F]">
            <div className="h-5 w-48 rounded bg-zinc-200 dark:bg-zinc-800" />
            <div className="mt-4 h-20 rounded-xl bg-zinc-100 dark:bg-[#0E1116]" />
          </div>
        ) : displayedTracks.length === 0 ? (
          <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center dark:border-zinc-800 dark:bg-[#14181F]">
            <p className="font-display text-base font-bold text-zinc-900 dark:text-white">
              {showcaseTab === 'video'
                ? 'No video snippets yet'
                : 'No audio demos yet'}
            </p>
            <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
              {isOwnProfile
                ? 'Hit Drop a Demo to post your first one.'
                : `@${profile.username ?? 'member'} hasn't dropped any ${
                    showcaseTab === 'video' ? 'video snippets' : 'audio demos'
                  } yet.`}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {displayedTracks.map((track) => (
              <TrackCard
                key={track.id}
                track={track}
                currentUserId={currentUser?.id ?? null}
                onToggleReaction={onToggleReaction}
                onAddComment={onAddComment}
                onDeleteComment={onDeleteComment}
                onDeleteTrack={onDeleteTrack}
                onNavigateToProfile={onNavigateToProfile}
                onRequireSignIn={onRequireSignIn}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
