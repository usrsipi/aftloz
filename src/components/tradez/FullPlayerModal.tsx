import {
  ArrowLeftRight,
  Bookmark,
  Check,
  Crown,
  Disc3,
  Gamepad2,
  Instagram,
  Link2,
  MessageSquare,
  Pencil,
  Play,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {motion} from 'motion/react';
import {useEffect, useMemo, useRef, useState} from 'react';
import {useAudioPlayer} from '../../context/AudioPlayerContext';
import {shareOrCopyTrackLink, useSavedTracks} from '../../context/SavedTracksContext';
import {useToast} from '../../context/ToastContext';
import {getCoverThemeOption} from '../../lib/coverThemes';
import {isEmbedMediaType} from '../../lib/embedMedia';
import {cleanDisplayTitle, formatRelativeTime} from '../../lib/formatters';
import {getDisplayName} from '../../lib/profileDisplay';
import {calculateMemberPoints, getRankInfo} from '../../lib/ranks';
import {isSafeHttpUrl} from '../../lib/validation';
import {
  UNDETERMINED_GENRE,
  type AuthProviderType,
  type KlipyMediaType,
  type ReactionEmoji,
  type TrackWithDetails,
} from '../../types/database';
import {CrewInlineBadge} from '../crew/CrewInlineBadge';
import {CommentSection} from '../interactions/CommentSection';
import {ReactionBar} from '../interactions/ReactionBar';
import {EqualizerBars} from '../layout/MotionPrimitives';
import {
  SpotifyBrandIcon,
  TikTokLogoIcon,
  YouTubeBrandIcon,
} from '../layout/ProviderBadge';
import {UserAvatar} from '../layout/UserAvatar';
import {OgFoundingBadge} from '../og/OgFoundingBadge';
import {CountryFlag} from '../profile/CountryFlag';
import {EmbedPlayerCard} from './EmbedPlayerCard';
import {VideoSnippetPlayer} from './VideoSnippetPlayer';
import {WaveformPlayer} from './WaveformPlayer';

interface FullPlayerModalProps {
  track: TrackWithDetails;
  currentUserId: string | null;
  currentProvider: AuthProviderType | null;
  isOwner?: boolean;
  isTimedOut?: boolean;
  allowCommentLikes?: boolean;
  onClose: () => void;
  onToggleReaction: (trackId: string, emoji: ReactionEmoji) => Promise<void> | void;
  onAddComment: (
    trackId: string,
    body: string,
    replyTarget?: {
      parentId: string;
      username: string;
      recipientId?: string;
      recipientProvider?: AuthProviderType;
    } | null,
    media?: {
      url: string;
      type: KlipyMediaType;
    } | null,
  ) => Promise<void>;
  onDeleteComment: (trackId: string, commentId: string) => Promise<void>;
  onToggleCommentLike?: (trackId: string, commentId: string) => Promise<void> | void;
  onEditTrack?: (track: TrackWithDetails) => void;
  onDeleteTrack: (trackId: string) => Promise<void>;
  onSuggestGenre?: (track: TrackWithDetails) => void;
  onOfferTrade?: (track: TrackWithDetails) => void;
  onNavigateToProfile?: (username: string) => void;
  onRequireSignIn?: (reason: string) => void;
}

export function FullPlayerModal({
  track,
  currentUserId,
  currentProvider,
  isOwner = false,
  isTimedOut = false,
  allowCommentLikes = true,
  onClose,
  onToggleReaction,
  onAddComment,
  onDeleteComment,
  onToggleCommentLike,
  onEditTrack,
  onDeleteTrack,
  onSuggestGenre,
  onOfferTrade,
  onNavigateToProfile,
  onRequireSignIn,
}: FullPlayerModalProps) {
  const {activeTrackId, isPlaying} = useAudioPlayer();
  const {isSaved, toggleSaved} = useSavedTracks();
  const {showError, showSuccess} = useToast();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  const isPlayingLive = activeTrackId === track.id && isPlaying;
  const saved = isSaved(track.id);
  const isOwnPost = Boolean(
    currentUserId &&
      track.user_id === currentUserId &&
      (!track.provider || !currentProvider || track.provider === currentProvider),
  );
  const canManagePost = isOwnPost || isOwner;
  const isVipFounder = track.profile?.is_owner === true;
  const handleUsername = track.profile?.username;
  const displayName = getDisplayName(track.profile, '@member');
  const genreLabel = track.genre?.trim() || UNDETERMINED_GENRE;
  const isUndeterminedGenre = genreLabel === UNDETERMINED_GENRE;
  const isSpotifyShare = track.media_type === 'spotify';
  const safeCoverUrl = isSafeHttpUrl(track.cover_url) ? track.cover_url! : null;
  const coverThemeMeta = getCoverThemeOption(track.cover_theme);
  const likeCount = track.reactions.find((r) => r.emoji === 'like')?.count ?? 0;
  const playsCount = Math.max(0, Number(track.plays_count ?? 0));

  const authorRank = useMemo(
    () =>
      getRankInfo(
        calculateMemberPoints({
          dropsCount: 1,
          tradeWinsCount: track.profile?.successful_trades_count ?? 0,
          fireCount: likeCount,
          streakDays: track.profile?.streak_days ?? 0,
        }),
      ),
    [track.profile?.successful_trades_count, track.profile?.streak_days, likeCount],
  );

  const socialLinks = useMemo(() => {
    const p = track.profile;
    if (!p) return [];
    const items: Array<{key: string; label: string; href: string; kind: 'yt' | 'tt' | 'ig' | 'rb'}> = [];
    if (isSafeHttpUrl(p.youtube_url)) {
      items.push({key: 'yt', label: 'YouTube', href: p.youtube_url!, kind: 'yt'});
    }
    if (isSafeHttpUrl(p.tiktok_url)) {
      items.push({key: 'tt', label: 'TikTok', href: p.tiktok_url!, kind: 'tt'});
    }
    if (isSafeHttpUrl(p.instagram_url)) {
      items.push({key: 'ig', label: 'Instagram', href: p.instagram_url!, kind: 'ig'});
    }
    if (isSafeHttpUrl(p.roblox_url)) {
      items.push({key: 'rb', label: 'Roblox', href: p.roblox_url!, kind: 'rb'});
    }
    return items;
  }, [track.profile]);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, [onClose]);

  const handleToggleSave = () => {
    const added = toggleSaved(track.id);
    showSuccess(added ? 'Saved to bookmarks' : 'Removed from saved');
  };

  const handleShareLink = async () => {
    const result = await shareOrCopyTrackLink(track.id, track.title);
    if (result === 'copied') {
      setCopiedLink(true);
      showSuccess('Link copied', 'Share this demo anywhere.');
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopiedLink(false), 1800);
    } else if (result === 'shared') {
      showSuccess('Shared demo link');
    } else {
      showError('Could not copy link');
    }
  };

  const handleTradeClick = () => {
    if (isTimedOut) {
      showError('Timed out', 'You cannot start trades while timed out.');
      return;
    }
    if (!currentUserId) {
      if (onRequireSignIn) {
        onRequireSignIn('Sign in with Discord or Google to send a trade offer.');
      } else {
        showError('Sign in required', 'Sign in to offer a trade.');
      }
      return;
    }
    onClose();
    onOfferTrade?.(track);
  };

  const handleConfirmDelete = async () => {
    setDeleting(true);
    try {
      await onDeleteTrack(track.id);
      onClose();
    } finally {
      setDeleting(false);
      setConfirmDelete(false);
    }
  };

  const mediaBrandIcon =
    track.media_type === 'youtube' ? (
      <span title="YouTube" className="inline-flex shrink-0 items-center text-[#C2847C]">
        <YouTubeBrandIcon className="h-4 w-4" />
      </span>
    ) : track.media_type === 'spotify' ? (
      <span title="Spotify" className="inline-flex shrink-0 items-center text-[#739F82]">
        <SpotifyBrandIcon className="h-4 w-4" />
      </span>
    ) : track.media_type === 'tiktok' ? (
      <span title="TikTok" className="inline-flex shrink-0 items-center text-zinc-900 dark:text-zinc-200">
        <TikTokLogoIcon className="h-3.5 w-3.5" />
      </span>
    ) : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="full-player-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 backdrop-blur-sm sm:p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{opacity: 0, scale: 0.97, y: 12}}
        animate={{opacity: 1, scale: 1, y: 0}}
        exit={{opacity: 0, scale: 0.98, y: 8}}
        transition={{duration: 0.18, ease: [0.22, 1, 0.36, 1]}}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-zinc-200/80 bg-white shadow-2xl dark:border-white/[0.1] dark:bg-[#141820]"
      >
        {/* Top Modal Header */}
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-zinc-200/80 px-4 py-3 sm:px-5 dark:border-white/[0.07]">
          <div className="flex min-w-0 items-center gap-2.5">
            {handleUsername ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onNavigateToProfile?.(handleUsername);
                }}
                className="flex min-w-0 items-center gap-2.5 text-left transition-opacity hover:opacity-85"
              >
                <UserAvatar
                  username={handleUsername}
                  avatarUrl={track.profile?.avatar_url}
                  isOwner={isVipFounder}
                  rankRingClass={authorRank.ringClass}
                  size="sm"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`truncate text-sm font-bold ${
                        isVipFounder
                          ? 'aftloz-owner-rainbow'
                          : 'text-zinc-900 dark:text-zinc-100'
                      }`}
                    >
                      {displayName}
                    </span>
                    <CountryFlag code={track.profile?.country_code} size="xs" />
                    {isVipFounder ? (
                      <Crown
                        className="h-3.5 w-3.5 shrink-0 text-[var(--aftloz-accent)]"
                        aria-label="Owner"
                      />
                    ) : null}
                    <CrewInlineBadge crew={track.profile?.crew} />
                    <OgFoundingBadge ogNumber={track.profile?.og_number} />
                  </div>
                  <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                    @{handleUsername} · {formatRelativeTime(track.created_at)}
                    {!isUndeterminedGenre ? ` · ${genreLabel}` : ''}
                  </p>
                </div>
              </button>
            ) : (
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-zinc-900 dark:text-zinc-100">
                  {displayName}
                </p>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  {formatRelativeTime(track.created_at)}
                </p>
              </div>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {socialLinks.length > 0 ? (
              <div className="hidden items-center gap-1 pr-1 sm:flex">
                {socialLinks.map((s) => (
                  <a
                    key={s.key}
                    href={s.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={s.label}
                    aria-label={`${displayName} on ${s.label}`}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200/80 text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:border-white/[0.07] dark:text-zinc-400 dark:hover:bg-white/[0.06] dark:hover:text-white"
                  >
                    {s.kind === 'yt' ? (
                      <YouTubeBrandIcon className="h-3.5 w-3.5 text-[#C2847C]" />
                    ) : s.kind === 'tt' ? (
                      <TikTokLogoIcon className="h-3 w-3" />
                    ) : s.kind === 'ig' ? (
                      <Instagram className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Gamepad2 className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </a>
                ))}
              </div>
            ) : null}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close player"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-200/80 text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:border-white/[0.08] dark:text-zinc-400 dark:hover:bg-white/[0.06] dark:hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Main Body: Player Stage + Notes/Actions & Comments */}
        <div className="grid min-h-0 flex-1 grid-rows-[auto_minmax(0,1fr)] overflow-y-auto lg:grid-cols-[minmax(0,1.2fr)_minmax(340px,0.85fr)] lg:grid-rows-1 lg:overflow-hidden">
          {/* Left: Expanded Stage & Track Info */}
          <div className="min-h-0 space-y-4 p-4 sm:p-5 lg:overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  {mediaBrandIcon}
                  <h2
                    id="full-player-title"
                    className="line-clamp-2 font-display text-xl font-bold leading-tight tracking-tight text-zinc-900 sm:text-2xl dark:text-white"
                  >
                    {cleanDisplayTitle(track.title)}
                  </h2>
                  {isPlayingLive ? <EqualizerBars playing className="shrink-0" /> : null}
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400">
                  <span
                    className="inline-flex items-center gap-1 font-mono tabular-nums"
                    title={`${playsCount} plays`}
                  >
                    <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                    <span>{playsCount.toLocaleString()}</span>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                    <MessageSquare className="h-3 w-3" aria-hidden="true" />
                    <span>{track.comments.length}</span>
                  </span>
                  {!isUndeterminedGenre ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{genreLabel}</span>
                    </>
                  ) : null}
                </div>
              </div>
            </div>

            {/* Stage */}
            {isEmbedMediaType(track.media_type) ? (
              <EmbedPlayerCard
                trackId={track.id}
                url={track.audio_url}
                title={track.title}
                coverUrl={safeCoverUrl}
                countPlayOnMount
              />
            ) : track.media_type === 'video' ? (
              <VideoSnippetPlayer
                trackId={track.id}
                videoUrl={track.audio_url}
                initialDurationSeconds={track.duration_seconds}
                title={track.title}
                authorName={displayName}
              />
            ) : (
              <div className="space-y-4">
                <div
                  className="relative flex aspect-[16/7] w-full items-center justify-center overflow-hidden rounded-2xl border border-zinc-200/80 dark:border-white/[0.08]"
                  style={{
                    background: safeCoverUrl ? undefined : coverThemeMeta.gradient,
                  }}
                >
                  {safeCoverUrl ? (
                    <img
                      src={safeCoverUrl}
                      alt={track.title}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <Disc3
                      className={`h-16 w-16 opacity-90 ${isPlayingLive ? 'animate-spin' : ''}`}
                      style={{
                        color: coverThemeMeta.accentText,
                        animationDuration: '5s',
                      }}
                    />
                  )}
                </div>

                <WaveformPlayer
                  trackId={track.id}
                  audioUrl={track.audio_url}
                  initialDurationSeconds={track.duration_seconds}
                  trackTitle={track.title}
                  authorName={displayName}
                  coverUrl={safeCoverUrl}
                  coverTheme={track.cover_theme ?? coverThemeMeta.id}
                  waveformPeaks={track.waveform_peaks ?? null}
                />
              </div>
            )}

            {/* Notes / Description */}
            {track.description ? (
              <div className="rounded-xl border border-zinc-200/75 bg-zinc-50/70 px-4 py-3 dark:border-white/[0.06] dark:bg-white/[0.02]">
                <p className="whitespace-pre-line text-sm leading-relaxed text-zinc-700 dark:text-zinc-200">
                  {track.description}
                </p>
              </div>
            ) : null}

            {/* Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-zinc-200/75 pt-3.5 dark:border-white/[0.06]">
              <ReactionBar
                reactions={track.reactions}
                disabled={isTimedOut}
                onToggleReaction={(emoji) => {
                  if (isTimedOut) return;
                  if (!currentUserId) {
                    if (onRequireSignIn) {
                      onRequireSignIn('Sign in with Discord or Google to react.');
                    } else {
                      showError('Sign in required', 'Sign in to react to demos.');
                    }
                    return;
                  }
                  void onToggleReaction(track.id, emoji);
                }}
              />

              <div className="flex flex-wrap items-center gap-2">
                {!isOwnPost && !isSpotifyShare && onOfferTrade ? (
                  <button
                    type="button"
                    disabled={isTimedOut}
                    onClick={handleTradeClick}
                    className="aftloz-accent-soft inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3.5 text-xs font-bold transition-colors hover:brightness-105 disabled:opacity-50"
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Trade</span>
                  </button>
                ) : null}

                <button
                  type="button"
                  onClick={handleToggleSave}
                  aria-pressed={saved}
                  aria-label={saved ? 'Remove from saved' : 'Save demo'}
                  className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                    saved
                      ? 'aftloz-accent-soft hover:brightness-110'
                      : 'border-zinc-200/80 bg-zinc-50 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-zinc-300 dark:hover:bg-white/[0.1] dark:hover:text-white'
                  }`}
                >
                  <Bookmark
                    className={`h-3.5 w-3.5 ${saved ? 'fill-current' : ''}`}
                    aria-hidden="true"
                  />
                  <span>{saved ? 'Saved' : 'Save'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleShareLink()}
                  aria-label="Copy link to demo"
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-zinc-200/80 bg-zinc-50 px-3 text-xs font-semibold text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-zinc-300 dark:hover:bg-white/[0.1] dark:hover:text-white"
                >
                  {copiedLink ? (
                    <Check className="aftloz-accent-text h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{copiedLink ? 'Copied' : 'Copy Link'}</span>
                </button>
              </div>
            </div>

            {/* Suggest Genre / Edit / Delete */}
            {(isUndeterminedGenre && onSuggestGenre) || canManagePost ? (
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                {isUndeterminedGenre && onSuggestGenre ? (
                  <button
                    type="button"
                    disabled={isTimedOut}
                    onClick={() => {
                      if (!currentUserId) {
                        onRequireSignIn?.('Sign in with Discord or Google to suggest a genre.');
                        return;
                      }
                      onClose();
                      onSuggestGenre(track);
                    }}
                    className="aftloz-accent-text inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-zinc-200/80 px-2.5 text-xs font-semibold hover:bg-zinc-100 disabled:opacity-50 dark:border-white/[0.07] dark:hover:bg-white/[0.05]"
                  >
                    <Tag className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Suggest Genre</span>
                  </button>
                ) : null}

                {canManagePost && onEditTrack ? (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onEditTrack(track);
                    }}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-zinc-200/80 px-2.5 text-xs font-semibold text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:border-white/[0.07] dark:text-zinc-300 dark:hover:bg-white/[0.05] dark:hover:text-white"
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isOwner && !isOwnPost ? 'Owner Edit' : 'Edit'}</span>
                  </button>
                ) : null}

                {canManagePost ? (
                  confirmDelete ? (
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={deleting}
                        onClick={handleConfirmDelete}
                        className="min-h-[34px] rounded-lg bg-[#9E5F55] px-3 text-xs font-bold text-[#F7F5F2] hover:brightness-110 disabled:opacity-50"
                      >
                        {deleting ? 'Deleting...' : 'Confirm Delete'}
                      </button>
                      <button
                        type="button"
                        disabled={deleting}
                        onClick={() => setConfirmDelete(false)}
                        className="min-h-[34px] px-2 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#B87A70]/30 px-2.5 text-xs font-semibold text-[#B87A70] hover:bg-[#B87A70]/10"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{isOwner && !isOwnPost ? 'Owner Delete' : 'Delete'}</span>
                    </button>
                  )
                ) : null}
              </div>
            ) : null}
          </div>

          {/* Right: Full Threaded Comments */}
          <aside className="flex min-h-0 flex-col border-t border-zinc-200/80 bg-zinc-50/40 p-4 sm:p-5 lg:overflow-y-auto lg:border-l lg:border-t-0 dark:border-white/[0.08] dark:bg-[#0D1016]/70">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Comments</span>
                <span className="font-mono tabular-nums text-zinc-400">
                  ({track.comments.length})
                </span>
              </h3>
            </div>

            <CommentSection
              trackId={track.id}
              trackOwnerId={track.user_id}
              trackOwnerProvider={track.provider}
              comments={track.comments}
              currentUserId={currentUserId}
              currentProvider={currentProvider}
              isOwner={isOwner}
              isTimedOut={isTimedOut}
              allowCommentLikes={allowCommentLikes}
              onAddComment={onAddComment}
              onDeleteComment={onDeleteComment}
              onToggleCommentLike={onToggleCommentLike}
              onNavigateToProfile={(username) => {
                onClose();
                onNavigateToProfile?.(username);
              }}
              onRequireSignIn={onRequireSignIn}
            />
          </aside>
        </div>
      </motion.div>
    </div>
  );
}
