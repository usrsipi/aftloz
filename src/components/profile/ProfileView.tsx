import type {Session, User} from '@supabase/supabase-js';
import {motion, useReducedMotion} from 'motion/react';
import {useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent} from 'react';
import {useToast} from '../../context/ToastContext';
import type {AchievementStats} from '../../lib/achievements';
import {isSafeHttpUrl} from '../../lib/validation';
import {achievementService} from '../../services/achievementService';
import {authService} from '../../services/authService';
import {
  friendService,
  type PairFriendshipState,
} from '../../services/friendService';
import {uploadService} from '../../services/uploadService';
import type {
  AuthProviderType,
  FriendshipRecord,
  KlipyMediaType,
  Profile,
  ProfileSummary,
  ReactionEmoji,
  TrackWithDetails,
} from '../../types/database';
import {BannerCropperModal} from './BannerCropperModal';
import {ProfileHero} from './ProfileHero';
import {ProfileMediaTabs} from './ProfileMediaTabs';
import {SocialLinksEditor, type ProfileSavePayload} from './SocialLinksEditor';

interface ProfileViewProps {
  profile: Profile;
  tracks: TrackWithDetails[];
  loadingTracks?: boolean;
  currentUser: User | null;
  currentSession?: Session | null;
  currentProvider: AuthProviderType | null;
  isOwnProfile: boolean;
  isOwner?: boolean;
  onProfileUpdated?: (profile: Profile) => void;
  onSignOut?: () => Promise<void>;
  onOpenDMWithProfile?: (target: ProfileSummary) => void;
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
  onEditTrack?: (track: TrackWithDetails) => void;
  onDeleteTrack: (trackId: string) => Promise<void>;
  onSuggestGenre?: (track: TrackWithDetails) => void;
  onOfferTrade?: (track: TrackWithDetails) => void;
  onOpenFullPlayer?: (track: TrackWithDetails) => void;
  onRequestTrade?: () => void;
  onModerateUser?: (target: Profile) => void;
  onNavigateToProfile?: (username: string) => void;
  onRequireSignIn?: (reason: string) => void;
}

export function ProfileView({
  profile,
  tracks,
  loadingTracks = false,
  currentUser,
  currentSession,
  currentProvider,
  isOwnProfile,
  isOwner = false,
  onProfileUpdated,
  onSignOut,
  onOpenDMWithProfile,
  onToggleReaction,
  onAddComment,
  onDeleteComment,
  onEditTrack,
  onDeleteTrack,
  onSuggestGenre,
  onOfferTrade,
  onOpenFullPlayer,
  onRequestTrade,
  onModerateUser,
  onNavigateToProfile,
  onRequireSignIn,
}: ProfileViewProps) {
  const prefersReducedMotion = useReducedMotion();
  const {showError, showSuccess, upsertProgressToast, dismissToast} = useToast();
  const bannerInputRef = useRef<HTMLInputElement | null>(null);

  const [isEditing, setIsEditing] = useState(false);
  const [cropperFile, setCropperFile] = useState<File | null>(null);
  const [bannerSaving, setBannerSaving] = useState(false);
  const [syncingDiscord, setSyncingDiscord] = useState(false);
  const [bannerImgFailed, setBannerImgFailed] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [friendships, setFriendships] = useState<FriendshipRecord[]>([]);
  const [loadingFriendships, setLoadingFriendships] = useState(false);
  const [friendshipState, setFriendshipState] = useState<PairFriendshipState>({
    status: 'none',
    friendshipId: null,
  });
  const [friendBusy, setFriendBusy] = useState(false);
  const [achievementStats, setAchievementStats] = useState<AchievementStats | null>(null);

  const targetProvider = (profile.provider ?? 'google') as AuthProviderType;

  const loadFriendsData = useCallback(async () => {
    if (!currentUser || !currentProvider) {
      setFriendships([]);
      setFriendshipState({status: 'none', friendshipId: null});
      return;
    }

    if (isOwnProfile) {
      setLoadingFriendships(true);
      try {
        const list = await friendService.getFriendships(
          currentUser.id,
          currentProvider,
        );
        setFriendships(list);
      } catch {
        // Silent fallback when friends table not migrated yet
      } finally {
        setLoadingFriendships(false);
      }
    } else {
      try {
        const state = await friendService.getFriendshipStatus(
          currentUser.id,
          currentProvider,
          profile.id,
          targetProvider,
        );
        setFriendshipState(state);
      } catch {
        // Ignore gracefully
      }
    }
  }, [currentUser, currentProvider, isOwnProfile, profile.id, targetProvider]);

  useEffect(() => {
    void loadFriendsData();
  }, [loadFriendsData]);

  const savedBannerUrl = isSafeHttpUrl(profile.banner_url)
    ? (profile.banner_url ?? null)
    : null;
  const displayedBannerUrl = !bannerImgFailed ? savedBannerUrl : null;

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

  useEffect(() => {
    let cancelled = false;
    const hasSocialLinks = Boolean(
      isSafeHttpUrl(profile.youtube_url) ||
        isSafeHttpUrl(profile.tiktok_url) ||
        isSafeHttpUrl(profile.instagram_url) ||
        profile.discord_handle?.trim() ||
        profile.roblox_url?.trim(),
    );
    const hasCrew = Boolean(profile.crew_id || profile.crew);

    void achievementService
      .fetchProfileAchievementStats(profile.id, targetProvider, {
        successful_trades_count: profile.successful_trades_count ?? 0,
        demos_count: stats.totalPosts,
        reactions_received_count: stats.reactionTotal,
        has_crew: hasCrew,
        has_social_links: hasSocialLinks,
      })
      .then((loaded) => {
        if (cancelled) return;
        setAchievementStats(loaded);
        if (isOwnProfile && currentUser && currentProvider) {
          achievementService.syncUnlockToasts(
            currentUser.id,
            currentProvider,
            loaded,
            (ach) => {
              showSuccess(
                'Achievement Unlocked!',
                `${ach.emoji} ${ach.title} — ${ach.description}`,
              );
            },
          );
        }
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [
    profile.id,
    targetProvider,
    profile.successful_trades_count,
    profile.crew_id,
    profile.crew,
    profile.youtube_url,
    profile.tiktok_url,
    profile.instagram_url,
    profile.discord_handle,
    profile.roblox_url,
    stats.totalPosts,
    stats.reactionTotal,
    isOwnProfile,
    currentUser,
    currentProvider,
    showSuccess,
  ]);

  const handleBannerSelect = (e: ChangeEvent<HTMLInputElement>) => {
    setFormError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    const validation = uploadService.validateImageFile(file);
    if (!validation.valid) {
      setFormError(validation.error);
      showError('Invalid banner', validation.error);
      if (bannerInputRef.current) bannerInputRef.current.value = '';
      return;
    }

    setCropperFile(file);
  };

  const handleApplyBannerCrop = async (
    croppedFile: File,
    positionY: number,
  ) => {
    if (!currentUser || !isOwnProfile) return;
    const toastId = 'banner-upload-progress';
    setBannerSaving(true);
    setFormError(null);

    try {
      upsertProgressToast(
        toastId,
        'Uploading banner to AFTLOZ...',
        'Preparing signed upload',
        8,
      );
      const signed = await uploadService.fetchSignedUploadPayload();
      const uploaded = await uploadService.uploadMediaToCloudinary(
        croppedFile,
        signed,
        (pct) => {
          upsertProgressToast(
            toastId,
            'Uploading banner to AFTLOZ...',
            'Uploading image',
            pct,
          );
        },
      );

      const updated = await authService.upsertProfile(currentUser, {
        username: profile.username ?? 'member',
        displayName: profile.display_name ?? '',
        bio: profile.bio ?? null,
        bannerUrl: uploaded.secure_url,
        bannerPositionY: positionY,
        youtubeUrl: profile.youtube_url ?? '',
        tiktokUrl: profile.tiktok_url ?? '',
        discordHandle: profile.discord_handle ?? '',
        instagramUrl: profile.instagram_url ?? '',
        robloxUrl: profile.roblox_url ?? '',
        currentProfile: profile,
      });

      dismissToast(toastId);
      setBannerImgFailed(false);
      setCropperFile(null);
      if (bannerInputRef.current) bannerInputRef.current.value = '';
      onProfileUpdated?.(updated);
      showSuccess('Banner updated');
    } catch (err) {
      dismissToast(toastId);
      const msg =
        err instanceof Error ? err.message : 'Could not update banner.';
      setFormError(msg);
      showError('Banner upload failed', msg);
    } finally {
      setBannerSaving(false);
    }
  };

  const handleRemoveBanner = async () => {
    if (!currentUser || !isOwnProfile) return;
    setBannerSaving(true);
    setFormError(null);
    try {
      const updated = await authService.upsertProfile(currentUser, {
        username: profile.username ?? 'member',
        displayName: profile.display_name ?? '',
        bio: profile.bio ?? null,
        bannerUrl: null,
        bannerPositionY: 50,
        youtubeUrl: profile.youtube_url ?? '',
        tiktokUrl: profile.tiktok_url ?? '',
        discordHandle: profile.discord_handle ?? '',
        instagramUrl: profile.instagram_url ?? '',
        robloxUrl: profile.roblox_url ?? '',
        currentProfile: profile,
      });
      if (bannerInputRef.current) bannerInputRef.current.value = '';
      setBannerImgFailed(false);
      onProfileUpdated?.(updated);
      showSuccess('Banner removed');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Could not remove banner.';
      showError('Update failed', msg);
    } finally {
      setBannerSaving(false);
    }
  };

  const handleSyncDiscord = async () => {
    if (!currentUser || !isOwnProfile || profile.provider !== 'discord' || syncingDiscord) {
      return;
    }
    setSyncingDiscord(true);
    setFormError(null);
    try {
      const res = await authService.syncProfileFromDiscord(
        currentUser,
        currentSession ?? null,
        {force: true, currentProfile: profile},
      );
      if (res.needsReauth) {
        await authService.signInWithOAuth('discord');
        return;
      }
      if (res.profile) {
        setBannerImgFailed(false);
        onProfileUpdated?.(res.profile);
      }
      showSuccess('Discord synced', 'Avatar, banner & accent updated.');
    } catch (err) {
      showError('Discord sync failed', err);
    } finally {
      setSyncingDiscord(false);
    }
  };

  const handleSave = async (payload: ProfileSavePayload) => {
    if (!currentUser || !isOwnProfile) return;
    setFormError(null);
    setSaving(true);

    try {
      const updated = await authService.upsertProfile(currentUser, {
        username: payload.username,
        displayName: payload.displayName ?? '',
        bio: payload.bio,
        countryCode: payload.countryCode,
        avatarUrl: payload.avatarUrl,
        youtubeUrl: payload.youtubeUrl ?? '',
        tiktokUrl: payload.tiktokUrl ?? '',
        discordHandle: payload.discordHandle ?? '',
        instagramUrl: payload.instagramUrl ?? '',
        robloxUrl: payload.robloxUrl ?? '',
        currentProfile: profile,
      });

      setIsEditing(false);
      onProfileUpdated?.(updated);
      showSuccess(
        'Profile saved',
        updated.display_name ? updated.display_name : `@${updated.username}`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not save profile.';
      setFormError(msg);
      showError('Update failed', msg);
    } finally {
      setSaving(false);
    }
  };

  const handleSendFriendRequest = async () => {
    if (!currentUser || !currentProvider) {
      onRequireSignIn?.('Sign in with Discord or Google to add friends.');
      return;
    }
    setFriendBusy(true);
    try {
      const created = await friendService.sendFriendRequest(
        currentUser.id,
        currentProvider,
        profile.id,
        targetProvider,
      );
      setFriendshipState({status: 'pending_outgoing', friendshipId: created.id});
      showSuccess('Friend request sent', `@${profile.username ?? 'member'}`);
    } catch (err) {
      showError('Friend request failed', err);
    } finally {
      setFriendBusy(false);
    }
  };

  const handleAcceptFriendRequest = async () => {
    if (!currentUser || !currentProvider || !friendshipState.friendshipId || friendBusy) return;
    const prev = friendshipState;
    setFriendshipState({
      status: 'accepted',
      friendshipId: friendshipState.friendshipId,
    });
    setFriendBusy(true);
    try {
      await friendService.acceptFriendRequest(
        friendshipState.friendshipId,
        currentUser.id,
        currentProvider,
        profile.id,
        targetProvider,
      );
      showSuccess('Friend added', `@${profile.username ?? 'member'}`);
    } catch (err) {
      setFriendshipState(prev);
      showError('Could not accept request', err);
    } finally {
      setFriendBusy(false);
    }
  };

  const handleRemoveOrDeclineFriend = async () => {
    if (!friendshipState.friendshipId) return;
    setFriendBusy(true);
    try {
      await friendService.removeOrDeclineFriendship(friendshipState.friendshipId);
      setFriendshipState({status: 'none', friendshipId: null});
      showSuccess(
        friendshipState.status === 'accepted'
          ? 'Removed from friends'
          : 'Friend request cancelled',
      );
    } catch (err) {
      showError('Could not update friend', err);
    } finally {
      setFriendBusy(false);
    }
  };

  const handleOpenDM = () => {
    if (!currentUser || !currentProvider) {
      onRequireSignIn?.('Sign in with Discord or Google to send a DM.');
      return;
    }
    onOpenDMWithProfile?.({
      id: profile.id,
      provider: targetProvider,
      username: profile.username,
      display_name: profile.display_name,
      avatar_url: profile.avatar_url,
      is_owner: profile.is_owner,
      discord_accent_color: profile.discord_accent_color,
    });
  };

  const handleRequestTrade = () => {
    if (!currentUser || !currentProvider) {
      onRequireSignIn?.('Sign in to send a trade offer.');
      return;
    }
    if (onRequestTrade) {
      onRequestTrade();
      return;
    }
    const tradeableTrack = tracks.find((t) => t.media_type !== 'spotify');
    if (tradeableTrack && onOfferTrade) {
      onOfferTrade(tradeableTrack);
    } else {
      showError(
        'No demos posted yet',
        'Send a message to ask them to drop a demo or post a Want List bounty first.',
      );
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <motion.section
        initial={prefersReducedMotion ? false : {opacity: 0, y: 10}}
        animate={{opacity: 1, y: 0}}
        transition={{duration: 0.25, ease: [0.16, 1, 0.3, 1]}}
        className={`rounded-2xl border bg-white dark:bg-[var(--aftloz-surface)] ${
          profile.is_owner === true
            ? 'border-[var(--aftloz-accent-border)]'
            : 'border-zinc-200/80 dark:border-white/[0.07]'
        }`}
      >
        <ProfileHero
          profile={profile}
          isOwnProfile={isOwnProfile}
          isViewerOwner={isOwner}
          isEditing={isEditing}
          saving={saving}
          bannerSaving={bannerSaving}
          displayedBannerUrl={displayedBannerUrl}
          bannerInputRef={bannerInputRef}
          stats={stats}
          achievementStats={achievementStats}
          friendshipState={friendshipState}
          friendBusy={friendBusy}
          onSendFriendRequest={handleSendFriendRequest}
          onAcceptFriendRequest={handleAcceptFriendRequest}
          onRemoveOrDeclineFriend={handleRemoveOrDeclineFriend}
          onOpenDM={handleOpenDM}
          onRequestTrade={!isOwnProfile ? handleRequestTrade : undefined}
          onModerateUser={
            onModerateUser ? () => onModerateUser(profile) : undefined
          }
          onBannerSelect={handleBannerSelect}
          onRemoveBanner={handleRemoveBanner}
          onBannerLoadError={() => setBannerImgFailed(true)}
          onToggleEdit={() => setIsEditing((prev) => !prev)}
          currentUserId={currentUser?.id ?? null}
          currentProvider={currentProvider}
          onProfileUpdated={onProfileUpdated}
          onRequireSignIn={
            onRequireSignIn
              ? (reason) =>
                  onRequireSignIn(
                    reason ?? 'Sign in to claim your Founding 100 OG badge.',
                  )
              : undefined
          }
        />

        {isOwnProfile && isEditing ? (
          <SocialLinksEditor
            profile={profile}
            saving={saving}
            syncingDiscord={syncingDiscord}
            uploadProgress={null}
            formError={formError}
            onClearFormError={() => setFormError(null)}
            onSave={handleSave}
            onSyncDiscord={handleSyncDiscord}
            onSignOut={onSignOut}
          />
        ) : null}
      </motion.section>

      <ProfileMediaTabs
        username={profile.username}
        tracks={tracks}
        loadingTracks={loadingTracks}
        isOwnProfile={isOwnProfile}
        isOwner={isOwner}
        currentUserId={currentUser?.id ?? null}
        currentProvider={currentProvider}
        audioCount={stats.audioCount}
        videoCount={stats.videoCount}
        friendships={friendships}
        loadingFriendships={loadingFriendships}
        onAcceptFriendship={async (fid, reqId, reqProv) => {
          if (!currentUser || !currentProvider) return;
          try {
            await friendService.acceptFriendRequest(
              fid,
              currentUser.id,
              currentProvider,
              reqId,
              reqProv,
            );
            showSuccess('Friend request accepted');
            await loadFriendsData();
          } catch (err) {
            showError('Accept failed', err);
          }
        }}
        onRemoveFriendship={async (fid) => {
          try {
            await friendService.removeOrDeclineFriendship(fid);
            showSuccess('Updated friends list');
            await loadFriendsData();
          } catch (err) {
            showError('Update failed', err);
          }
        }}
        onOpenDMWithProfile={onOpenDMWithProfile}
        onToggleReaction={onToggleReaction}
        onAddComment={onAddComment}
        onDeleteComment={onDeleteComment}
        onEditTrack={onEditTrack}
        onDeleteTrack={onDeleteTrack}
        onSuggestGenre={onSuggestGenre}
        onOfferTrade={onOfferTrade}
        onOpenFullPlayer={onOpenFullPlayer}
        onNavigateToProfile={onNavigateToProfile}
        onRequireSignIn={onRequireSignIn}
      />

      <BannerCropperModal
        isOpen={Boolean(cropperFile)}
        file={cropperFile}
        initialPositionY={profile.banner_position_y ?? 50}
        saving={bannerSaving}
        onCancel={() => {
          setCropperFile(null);
          if (bannerInputRef.current) bannerInputRef.current.value = '';
        }}
        onApply={handleApplyBannerCrop}
      />
    </div>
  );
}
