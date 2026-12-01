import type {User} from '@supabase/supabase-js';
import {motion, useReducedMotion} from 'motion/react';
import {useEffect, useMemo, useRef, useState, type ChangeEvent} from 'react';
import {useToast} from '../../context/ToastContext';
import {isSafeHttpUrl} from '../../lib/validation';
import {authService} from '../../services/authService';
import {uploadService} from '../../services/uploadService';
import type {
  AuthProviderType,
  Profile,
  ReactionEmoji,
  TrackWithDetails,
} from '../../types/database';
import {ProfileHero} from './ProfileHero';
import {ProfileMediaTabs} from './ProfileMediaTabs';
import {SocialLinksEditor, type ProfileSavePayload} from './SocialLinksEditor';

interface ProfileViewProps {
  profile: Profile;
  tracks: TrackWithDetails[];
  loadingTracks?: boolean;
  currentUser: User | null;
  currentProvider: AuthProviderType | null;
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

export function ProfileView({
  profile,
  tracks,
  loadingTracks = false,
  currentUser,
  currentProvider,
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
  const {showError, showSuccess} = useToast();
  const bannerInputRef = useRef<HTMLInputElement | null>(null);

  const [isEditing, setIsEditing] = useState(false);
  const [bannerFile, setBannerFile] = useState<File | null>(null);
  const [bannerPreviewUrl, setBannerPreviewUrl] = useState<string | null>(null);
  const [removeBanner, setRemoveBanner] = useState(false);
  const [bannerImgFailed, setBannerImgFailed] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    return () => {
      if (bannerPreviewUrl) URL.revokeObjectURL(bannerPreviewUrl);
    };
  }, [bannerPreviewUrl]);

  const savedBannerUrl = isSafeHttpUrl(profile.banner_url)
    ? (profile.banner_url ?? null)
    : null;
  const displayedBannerUrl = removeBanner
    ? null
    : bannerPreviewUrl ?? (!bannerImgFailed ? savedBannerUrl : null);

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

    if (bannerPreviewUrl) URL.revokeObjectURL(bannerPreviewUrl);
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
    if (bannerInputRef.current) bannerInputRef.current.value = '';
  };

  const handleSave = async (payload: ProfileSavePayload) => {
    if (!currentUser || !isOwnProfile) return;
    setFormError(null);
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
        username: payload.username,
        bio: payload.bio,
        bannerUrl: nextBannerUrl,
        youtubeUrl: payload.youtubeUrl ?? '',
        tiktokUrl: payload.tiktokUrl ?? '',
        discordHandle: payload.discordHandle ?? '',
        instagramUrl: payload.instagramUrl ?? '',
        robloxUrl: payload.robloxUrl ?? '',
      });

      if (bannerPreviewUrl) {
        URL.revokeObjectURL(bannerPreviewUrl);
        setBannerPreviewUrl(null);
      }
      setBannerFile(null);
      setRemoveBanner(false);
      setUploadProgress(null);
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

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <motion.section
        initial={prefersReducedMotion ? false : {opacity: 0, y: 10}}
        animate={{opacity: 1, y: 0}}
        transition={{duration: 0.25, ease: [0.16, 1, 0.3, 1]}}
        className="overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-[#1f2432] dark:bg-[#11141c]"
      >
        <ProfileHero
          profile={profile}
          isOwnProfile={isOwnProfile}
          isEditing={isEditing}
          saving={saving}
          displayedBannerUrl={displayedBannerUrl}
          hasPendingBannerFile={Boolean(bannerFile)}
          bannerInputRef={bannerInputRef}
          stats={stats}
          onBannerSelect={handleBannerSelect}
          onRemoveBanner={handleRemoveBanner}
          onBannerLoadError={() => setBannerImgFailed(true)}
          onToggleEdit={() => setIsEditing((prev) => !prev)}
        />

        {isOwnProfile && isEditing ? (
          <SocialLinksEditor
            profile={profile}
            saving={saving}
            uploadProgress={uploadProgress}
            formError={formError}
            onClearFormError={() => setFormError(null)}
            onSave={handleSave}
            onSignOut={onSignOut}
          />
        ) : null}
      </motion.section>

      <ProfileMediaTabs
        username={profile.username}
        tracks={tracks}
        loadingTracks={loadingTracks}
        isOwnProfile={isOwnProfile}
        currentUserId={currentUser?.id ?? null}
        currentProvider={currentProvider}
        audioCount={stats.audioCount}
        videoCount={stats.videoCount}
        onToggleReaction={onToggleReaction}
        onAddComment={onAddComment}
        onDeleteComment={onDeleteComment}
        onDeleteTrack={onDeleteTrack}
        onNavigateToProfile={onNavigateToProfile}
        onRequireSignIn={onRequireSignIn}
      />
    </div>
  );
}
