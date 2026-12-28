import type {Session, User} from '@supabase/supabase-js';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  Loader2,
  Sparkles,
  Users,
} from 'lucide-react';
import {motion, useReducedMotion} from 'motion/react';
import {useEffect, useRef, useState, type ChangeEvent, type FormEvent} from 'react';
import {useToast} from '../../context/ToastContext';
import {displayNameSchema, isSafeHttpUrl, usernameSchema} from '../../lib/validation';
import {authService, getCachedDiscordAssets} from '../../services/authService';
import {crewService} from '../../services/crewService';
import {uploadService} from '../../services/uploadService';
import type {CrewSummary, Profile} from '../../types/database';
import {ProviderBadge} from '../layout/ProviderBadge';
import {UserAvatar} from '../layout/UserAvatar';
import {BannerCropperModal} from '../profile/BannerCropperModal';
import {CountryFlag, CountryFlagPicker} from '../profile/CountryFlag';

interface OnboardingModalProps {
  user: User;
  session: Session | null;
  onComplete: (profile: Profile) => void;
  onSignOut: () => Promise<void>;
}

export function OnboardingModal({
  user,
  session,
  onComplete,
  onSignOut,
}: OnboardingModalProps) {
  const prefersReducedMotion = useReducedMotion();
  const {showError, showSuccess, upsertProgressToast, dismissToast} = useToast();
  const identity = authService.getAuthIdentity(user);
  const bannerInputRef = useRef<HTMLInputElement | null>(null);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  const [step, setStep] = useState<1 | 2>(1);
  const [username, setUsername] = useState(identity.suggestedHandle ?? '');
  const [displayName, setDisplayName] = useState(identity.suggestedDisplayName ?? '');
  const [bio, setBio] = useState('');
  const [countryCode, setCountryCode] = useState<string | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(identity.avatarUrl);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [bannerUrl, setBannerUrl] = useState<string | null>(null);
  const [bannerPosY, setBannerPosY] = useState<number>(50);
  const [accentColor, setAccentColor] = useState<string | null>(null);
  const [syncingDiscord, setSyncingDiscord] = useState(identity.provider === 'discord');

  const [crews, setCrews] = useState<CrewSummary[]>([]);
  const [loadingCrews, setLoadingCrews] = useState(true);
  const [selectedCrewId, setSelectedCrewId] = useState<string | null>(null);

  const [cropperFile, setCropperFile] = useState<File | null>(null);
  const [bannerUploading, setBannerUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    crewService
      .fetchApprovedCrewsList()
      .then((list) => {
        if (active) setCrews(list);
      })
      .catch(() => {
        if (active) setCrews([]);
      })
      .finally(() => {
        if (active) setLoadingCrews(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (identity.provider !== 'discord') {
      setSyncingDiscord(false);
      return;
    }

    let cancelled = false;
    const loadDiscordPreview = async () => {
      try {
        const token = session?.provider_token;
        const assets = token
          ? await authService.fetchDiscordUserProfile(token)
          : getCachedDiscordAssets(user.id);

        if (cancelled || !assets) return;
        if (assets.avatarUrl) setAvatarUrl(assets.avatarUrl);
        if (assets.bannerUrl) setBannerUrl(assets.bannerUrl);
        if (assets.accentColor) setAccentColor(assets.accentColor);
        if (assets.globalName) {
          setDisplayName((prev) => prev || assets.globalName || '');
        }
        if (assets.username) {
          setUsername((prev) => {
            if (prev.trim().length >= 3) return prev;
            const candidate = assets.username
              ?.trim()
              .replace(/\s+/g, '_')
              .replace(/[^a-zA-Z0-9_.-]/g, '')
              .slice(0, 20);
            return candidate && usernameSchema.safeParse(candidate).success
              ? candidate
              : prev;
          });
        }
      } finally {
        if (!cancelled) setSyncingDiscord(false);
      }
    };

    void loadDiscordPreview();
    return () => {
      cancelled = true;
    };
  }, [identity.provider, session?.provider_token, user.id]);

  const handleBannerSelect = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const validation = uploadService.validateImageFile(file);
    if (!validation.valid) {
      showError('Invalid banner', validation.error);
      if (bannerInputRef.current) bannerInputRef.current.value = '';
      return;
    }
    setCropperFile(file);
  };

  const handleApplyBannerCrop = async (croppedFile: File, positionY: number) => {
    const toastId = 'onboarding-banner-upload';
    setBannerUploading(true);
    try {
      upsertProgressToast(toastId, 'Uploading banner...', 'Preparing', 10);
      const signed = await uploadService.fetchSignedUploadPayload();
      const uploaded = await uploadService.uploadMediaToCloudinary(
        croppedFile,
        signed,
        (pct) => {
          upsertProgressToast(toastId, 'Uploading banner...', 'Uploading image', pct);
        },
      );
      dismissToast(toastId);
      setBannerUrl(uploaded.secure_url);
      setBannerPosY(positionY);
      setCropperFile(null);
      if (bannerInputRef.current) bannerInputRef.current.value = '';
      showSuccess('Banner ready');
    } catch (err) {
      dismissToast(toastId);
      showError('Banner upload failed', err);
    } finally {
      setBannerUploading(false);
    }
  };

  const handleAvatarSelect = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const validation = uploadService.validateImageFile(file);
    if (!validation.valid) {
      showError('Invalid photo', validation.error);
      if (avatarInputRef.current) avatarInputRef.current.value = '';
      return;
    }
    setAvatarUploading(true);
    try {
      const signed = await uploadService.fetchSignedUploadPayload();
      const uploaded = await uploadService.uploadMediaToCloudinary(file, signed);
      setAvatarUrl(uploaded.secure_url);
      showSuccess('Profile photo uploaded');
    } catch (err) {
      showError('Photo upload failed', err);
    } finally {
      setAvatarUploading(false);
      if (avatarInputRef.current) avatarInputRef.current.value = '';
    }
  };

  const handleNextStep = () => {
    setErrorMsg(null);
    const parsedHandle = usernameSchema.safeParse(username);
    if (!parsedHandle.success) {
      setErrorMsg(parsedHandle.error.issues[0]?.message ?? 'Invalid @handle.');
      return;
    }
    const parsedDisplay = displayNameSchema.safeParse(displayName);
    if (!parsedDisplay.success) {
      setErrorMsg(parsedDisplay.error.issues[0]?.message ?? 'Invalid display name.');
      return;
    }
    setStep(2);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const parsedHandle = usernameSchema.safeParse(username);
    if (!parsedHandle.success) {
      setErrorMsg(parsedHandle.error.issues[0]?.message ?? 'Invalid @handle.');
      setStep(1);
      return;
    }

    const parsedDisplay = displayNameSchema.safeParse(displayName);
    if (!parsedDisplay.success) {
      setErrorMsg(parsedDisplay.error.issues[0]?.message ?? 'Invalid display name.');
      setStep(1);
      return;
    }

    setSaving(true);
    try {
      const saved = await authService.saveOnboardingProfile(user, {
        username: parsedHandle.data,
        displayName: parsedDisplay.data,
        bio: bio.trim() || null,
        countryCode,
        avatarUrl,
        bannerUrl,
        bannerPositionY: bannerPosY,
        discordAccentColor: accentColor,
        crewId: selectedCrewId,
      });
      showSuccess('Welcome to AFTLOZ', `@${saved.username}`);
      onComplete(saved);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not save profile.';
      setErrorMsg(msg);
      showError('Onboarding failed', msg);
    } finally {
      setSaving(false);
    }
  };

  const safeBanner = isSafeHttpUrl(bannerUrl) ? bannerUrl : null;
  const previewTitle =
    displayName.trim() || (username.trim() ? `@${username.trim()}` : 'New Member');
  const selectedCrew = crews.find((c) => c.id === selectedCrewId) ?? null;

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 px-4 py-8 dark:bg-[var(--aftloz-bg)]">
      <motion.div
        initial={prefersReducedMotion ? false : {opacity: 0, y: 14, scale: 0.98}}
        animate={{opacity: 1, y: 0, scale: 1}}
        transition={{type: 'spring', stiffness: 360, damping: 28}}
        className="aftloz-card w-full max-w-xl overflow-hidden rounded-2xl border border-zinc-200/80 shadow-2xl dark:border-white/[0.09]"
      >
        {/* Live Profile Preview Banner */}
        <div className="relative z-0 h-28 w-full overflow-hidden bg-zinc-900 sm:h-32">
          {safeBanner ? (
            <img
              src={safeBanner}
              alt="Profile banner preview"
              referrerPolicy="no-referrer"
              style={{objectPosition: `center ${bannerPosY}%`}}
              className="h-full w-full object-cover"
            />
          ) : (
            <div
              className="h-full w-full"
              style={{
                background: accentColor
                  ? `radial-gradient(circle at 80% 20%, ${accentColor}55, transparent 60%), linear-gradient(135deg, ${accentColor}33 0%, #0A090B 80%)`
                  : 'radial-gradient(circle at 80% 20%, var(--aftloz-accent-soft), transparent 55%), radial-gradient(circle at 15% 85%, rgba(239,68,68,0.2), transparent 50%), linear-gradient(135deg, #17131a 0%, #0A090B 70%)',
              }}
            />
          )}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />

          <div className="absolute left-3 top-3 rounded-lg border border-white/15 bg-black/65 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur-md">
            Step {step} of 2
          </div>

          <input
            ref={bannerInputRef}
            id="onboarding-banner-input"
            type="file"
            accept=".jpg,.jpeg,.png,.webp,.gif,image/*"
            disabled={saving || bannerUploading}
            onChange={handleBannerSelect}
            className="sr-only"
          />
          <label
            htmlFor="onboarding-banner-input"
            className="absolute right-3 top-3 flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl border border-white/15 bg-black/70 px-3 text-xs font-semibold text-white backdrop-blur-md hover:bg-black/90"
          >
            {bannerUploading ? (
              <Loader2 className="aftloz-accent-text h-3.5 w-3.5 animate-spin" />
            ) : (
              <Camera className="aftloz-accent-text h-3.5 w-3.5" />
            )}
            <span>{safeBanner ? 'Change Banner' : 'Banner'}</span>
          </label>
        </div>

        <div className="relative z-20 p-5 pt-4 sm:p-7 sm:pt-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3.5">
              <div className="relative shrink-0">
                <UserAvatar
                  username={username || 'A'}
                  avatarUrl={avatarUrl}
                  size="lg"
                  className="h-14 w-14 ring-2 ring-zinc-200 sm:h-16 sm:w-16 dark:ring-[#1f2432]"
                />
                <input
                  ref={avatarInputRef}
                  id="onboarding-avatar-input"
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp,.gif,image/*"
                  disabled={saving || avatarUploading}
                  onChange={(e) => void handleAvatarSelect(e)}
                  className="sr-only"
                />
                <label
                  htmlFor="onboarding-avatar-input"
                  title="Upload profile photo"
                  aria-label="Upload profile photo"
                  className="absolute -bottom-1 -right-1 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-white bg-zinc-900 text-white shadow-md transition-transform hover:scale-105 dark:border-[var(--aftloz-surface)] dark:bg-zinc-100 dark:text-zinc-900"
                >
                  {avatarUploading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Camera className="h-3.5 w-3.5" />
                  )}
                </label>
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="truncate font-display text-lg font-extrabold text-zinc-900 dark:text-white">
                    {previewTitle}
                  </p>
                  <CountryFlag code={countryCode} size="md" />
                  <ProviderBadge provider={identity.provider} />
                  {selectedCrew ? (
                    <span className="aftloz-accent-soft inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold">
                      <Users className="h-3 w-3" />
                      {selectedCrew.crew_name}
                    </span>
                  ) : null}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                  <span className="truncate">
                    {syncingDiscord
                      ? 'Syncing Discord profile...'
                      : username.trim()
                        ? `@${username.trim()}`
                        : 'Set up your AFTLOZ profile'}
                  </span>
                  {avatarUrl ? (
                    <button
                      type="button"
                      onClick={() => setAvatarUrl(null)}
                      className="text-[11px] font-medium text-zinc-400 hover:text-[#B87A70]"
                    >
                      Remove photo
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {step === 1 ? (
              <>
                <div>
                  <label
                    htmlFor="onboarding-username"
                    className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
                  >
                    Unique @handle <span className="text-[#B87A70]">*</span>
                  </label>
                  <div className="mt-1.5 flex min-h-[44px] items-center overflow-hidden rounded-xl border border-zinc-200/80 bg-zinc-50 focus-within:border-[var(--aftloz-accent)] dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)]">
                    <span className="pl-3.5 text-sm font-bold text-zinc-400">@</span>
                    <input
                      id="onboarding-username"
                      type="text"
                      autoFocus
                      maxLength={20}
                      value={username}
                      onChange={(e) => {
                        setUsername(e.target.value);
                        if (errorMsg) setErrorMsg(null);
                      }}
                      placeholder="pasifika_bass"
                      className="h-full w-full bg-transparent px-2 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:text-zinc-100 dark:placeholder:text-[#a1a1aa]"
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                    3–20 chars · Unique handle @{username || 'handle'}
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="onboarding-display-name"
                    className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
                  >
                    Display Name <span className="font-normal text-zinc-400">(optional)</span>
                  </label>
                  <input
                    id="onboarding-display-name"
                    type="text"
                    maxLength={40}
                    value={displayName}
                    onChange={(e) => {
                      setDisplayName(e.target.value);
                      if (errorMsg) setErrorMsg(null);
                    }}
                    placeholder="DJ Pasifika"
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-zinc-200/80 bg-zinc-50 px-3.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[var(--aftloz-accent)] focus:outline-none dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-100 dark:placeholder:text-[#a1a1aa]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="onboarding-bio"
                    className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
                  >
                    Bio <span className="font-normal text-zinc-400">(optional)</span>
                  </label>
                  <textarea
                    id="onboarding-bio"
                    rows={2}
                    maxLength={280}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Your setup, island, or sound..."
                    className="mt-1.5 w-full rounded-xl border border-zinc-200/80 bg-zinc-50 px-3.5 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[var(--aftloz-accent)] focus:outline-none dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-100 dark:placeholder:text-[#a1a1aa]"
                  />
                </div>

                <CountryFlagPicker
                  id="onboarding-country-picker"
                  label="Country / Flag (optional)"
                  value={countryCode}
                  onChange={setCountryCode}
                  disabled={saving}
                />

                {errorMsg ? (
                  <p className="rounded-xl border border-[#B87A70]/35 bg-[#B87A70]/10 px-3.5 py-2.5 text-xs font-medium text-[#8C5249] dark:text-[#D19E95]">
                    {errorMsg}
                  </p>
                ) : null}

                <button
                  type="button"
                  onClick={handleNextStep}
                  disabled={saving || bannerUploading || avatarUploading}
                  className="aftloz-accent-bg flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-extrabold shadow-lg transition-all hover:brightness-110 active:scale-[0.98] disabled:opacity-50"
                >
                  <span>Next: Crew &amp; Finish</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </>
            ) : (
              <>
                <div>
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                      Pick a Community Crew <span className="font-normal text-zinc-400">(optional)</span>
                    </p>
                    {selectedCrewId ? (
                      <button
                        type="button"
                        onClick={() => setSelectedCrewId(null)}
                        className="text-[11px] font-semibold text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white"
                      >
                        Clear
                      </button>
                    ) : null}
                  </div>

                  {loadingCrews ? (
                    <div className="mt-2 flex items-center gap-2 rounded-xl border border-zinc-200/80 bg-zinc-50 p-3 text-xs text-zinc-500 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)]">
                      <Loader2 className="aftloz-accent-text h-4 w-4 animate-spin" />
                      <span>Loading approved crews...</span>
                    </div>
                  ) : crews.length === 0 ? (
                    <div className="mt-2 rounded-xl border border-zinc-200/80 bg-zinc-50 p-3 text-xs text-zinc-500 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-400">
                      No approved crews yet — you can join or submit one later in Community Crew.
                    </div>
                  ) : (
                    <div className="mt-2 grid max-h-48 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                      {crews.map((crew) => {
                        const active = selectedCrewId === crew.id;
                        return (
                          <button
                            key={crew.id}
                            type="button"
                            onClick={() => setSelectedCrewId(active ? null : crew.id)}
                            className={`flex min-h-[48px] items-center justify-between gap-2.5 rounded-xl border px-3 py-2 text-left transition-all ${
                              active
                                ? 'aftloz-accent-soft text-zinc-900 dark:text-white'
                                : 'border-zinc-200/80 bg-zinc-50 text-zinc-700 hover:border-zinc-300 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-300 dark:hover:border-white/[0.16]'
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              {crew.logo_url && isSafeHttpUrl(crew.logo_url) ? (
                                <img
                                  src={crew.logo_url}
                                  alt={crew.crew_name}
                                  className="h-8 w-8 shrink-0 rounded-lg object-cover"
                                />
                              ) : (
                                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-zinc-200 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                                  <Users className="h-4 w-4" />
                                </div>
                              )}
                              <div className="min-w-0">
                                <p className="truncate text-xs font-bold">{crew.crew_name}</p>
                                <p className="text-[10px] capitalize text-zinc-400">
                                  {crew.crew_type === 'both'
                                    ? 'Bass & Siren'
                                    : `${crew.crew_type} Crew`}
                                </p>
                              </div>
                            </div>
                            {active ? (
                              <Check className="aftloz-accent-text h-4 w-4 shrink-0" />
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {errorMsg ? (
                  <p className="rounded-xl border border-[#B87A70]/35 bg-[#B87A70]/10 px-3.5 py-2.5 text-xs font-medium text-[#8C5249] dark:text-[#D19E95]">
                    {errorMsg}
                  </p>
                ) : null}

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    disabled={saving}
                    className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-zinc-200 px-4 text-xs font-bold text-zinc-700 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    <span>Back</span>
                  </button>

                  <button
                    type="submit"
                    disabled={saving || bannerUploading}
                    className="aftloz-accent-bg flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl px-4 text-sm font-extrabold shadow-lg transition-all hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                    <span>{saving ? 'Saving Profile...' : 'Finish & Enter AFTLOZ'}</span>
                  </button>
                </div>
              </>
            )}
          </form>

          <div className="mt-4 border-t border-zinc-200/80 pt-3 text-center dark:border-white/[0.08]">
            <button
              type="button"
              onClick={onSignOut}
              className="min-h-[40px] px-3 text-xs font-medium text-zinc-500 transition-colors hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
            >
              Switch account
            </button>
          </div>
        </div>
      </motion.div>

      <BannerCropperModal
        isOpen={Boolean(cropperFile)}
        file={cropperFile}
        initialPositionY={bannerPosY}
        saving={bannerUploading}
        onCancel={() => {
          setCropperFile(null);
          if (bannerInputRef.current) bannerInputRef.current.value = '';
        }}
        onApply={handleApplyBannerCrop}
      />
    </div>
  );
}
