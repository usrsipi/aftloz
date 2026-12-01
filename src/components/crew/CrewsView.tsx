import {
  Check,
  Crown,
  FileVideo,
  Image as ImageIcon,
  Loader2,
  LogIn,
  MapPin,
  ShieldCheck,
  ShieldPlus,
  Upload,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import {useProfilePopover} from '../../context/ProfilePopoverContext';
import {useToast} from '../../context/ToastContext';
import {formatFileSize, formatRelativeTime} from '../../lib/formatters';
import {crewRequestSchema, isSafeHttpUrl} from '../../lib/validation';
import {crewService} from '../../services/crewService';
import {uploadService} from '../../services/uploadService';
import type {
  AuthProviderType,
  CrewRequestRecord,
  Profile,
} from '../../types/database';
import {UserAvatar} from '../layout/UserAvatar';

interface CrewsViewProps {
  userId: string | null;
  provider: AuthProviderType | null;
  profile: Profile | null;
  onNavigateToProfile: (username: string) => void;
  onOpenSignIn: (reason?: string) => void;
}

type CrewsSubTab = 'roster' | 'request' | 'applications';

export function CrewsView({
  userId,
  provider,
  profile,
  onNavigateToProfile,
  onOpenSignIn,
}: CrewsViewProps) {
  const {showError, showSuccess} = useToast();
  const popover = useProfilePopover();

  const isOwner = profile?.is_owner === true;

  const [subTab, setSubTab] = useState<CrewsSubTab>('roster');
  const [requests, setRequests] = useState<CrewRequestRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Request form state
  const [crewName, setCrewName] = useState('');
  const [crewLocation, setCrewLocation] = useState('');
  const [description, setDescription] = useState('');
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreviewUrl, setLogoPreviewUrl] = useState<string | null>(null);
  const [proofVideoFile, setProofVideoFile] = useState<File | null>(null);
  const [proofVideoPreviewUrl, setProofVideoPreviewUrl] = useState<string | null>(
    null,
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [uploadStage, setUploadStage] = useState('');
  const [uploadPercent, setUploadPercent] = useState(0);

  // Owner review busy state
  const [reviewingId, setReviewingId] = useState<string | null>(null);

  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);

  const loadCrews = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const list = await crewService.fetchCrewRequests();
      setRequests(list);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Could not load crew directory.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCrews();
  }, [loadCrews]);

  useEffect(() => {
    return () => {
      if (logoPreviewUrl) URL.revokeObjectURL(logoPreviewUrl);
    };
  }, [logoPreviewUrl]);

  useEffect(() => {
    return () => {
      if (proofVideoPreviewUrl) URL.revokeObjectURL(proofVideoPreviewUrl);
    };
  }, [proofVideoPreviewUrl]);

  const approvedCrews = useMemo(
    () => requests.filter((r) => r.status === 'approved'),
    [requests],
  );

  const pendingApplications = useMemo(
    () => requests.filter((r) => r.status === 'pending'),
    [requests],
  );

  const reviewedApplications = useMemo(
    () => requests.filter((r) => r.status !== 'pending'),
    [requests],
  );

  const myPendingRequests = useMemo(
    () =>
      userId && provider
        ? requests.filter(
            (r) =>
              r.requester_id === userId &&
              r.requester_provider === provider &&
              r.status === 'pending',
          )
        : [],
    [requests, userId, provider],
  );

  const handleLogoChange = (e: ChangeEvent<HTMLInputElement>) => {
    setFormError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    const validation = uploadService.validateImageFile(file);
    if (!validation.valid) {
      setLogoFile(null);
      if (logoPreviewUrl) URL.revokeObjectURL(logoPreviewUrl);
      setLogoPreviewUrl(null);
      if (logoInputRef.current) logoInputRef.current.value = '';
      setFormError(validation.error);
      showError('Invalid crew logo', validation.error);
      return;
    }

    if (logoPreviewUrl) URL.revokeObjectURL(logoPreviewUrl);
    setLogoFile(file);
    setLogoPreviewUrl(URL.createObjectURL(file));
  };

  const handleVideoChange = (e: ChangeEvent<HTMLInputElement>) => {
    setFormError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    const validation = uploadService.validateVideoFile(file);
    if (!validation.valid) {
      setProofVideoFile(null);
      if (proofVideoPreviewUrl) URL.revokeObjectURL(proofVideoPreviewUrl);
      setProofVideoPreviewUrl(null);
      if (videoInputRef.current) videoInputRef.current.value = '';
      setFormError(validation.error);
      showError('Invalid proof video', validation.error);
      return;
    }

    if (proofVideoPreviewUrl) URL.revokeObjectURL(proofVideoPreviewUrl);
    setProofVideoFile(file);
    setProofVideoPreviewUrl(URL.createObjectURL(file));
  };

  const resetForm = () => {
    setCrewName('');
    setCrewLocation('');
    setDescription('');
    setLogoFile(null);
    if (logoPreviewUrl) URL.revokeObjectURL(logoPreviewUrl);
    setLogoPreviewUrl(null);
    setProofVideoFile(null);
    if (proofVideoPreviewUrl) URL.revokeObjectURL(proofVideoPreviewUrl);
    setProofVideoPreviewUrl(null);
    if (logoInputRef.current) logoInputRef.current.value = '';
    if (videoInputRef.current) videoInputRef.current.value = '';
    setFormError(null);
    setUploadPercent(0);
    setUploadStage('');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setFormError(null);

    if (!userId || !provider) {
      onOpenSignIn('Sign in with Discord or Google to submit a crew request.');
      return;
    }

    const parsed = crewRequestSchema.safeParse({
      crewName,
      crewLocation,
      description,
    });

    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message ?? 'Check your crew details.';
      setFormError(msg);
      showError('Check crew details', msg);
      return;
    }

    if (!logoFile) {
      const msg = 'Crew Logo image is required.';
      setFormError(msg);
      showError('Logo required', msg);
      return;
    }

    if (!proofVideoFile) {
      const msg = 'Sound-System Proof Video is required.';
      setFormError(msg);
      showError('Proof video required', msg);
      return;
    }

    setSubmitting(true);
    setUploadStage('Authorizing crew media upload...');
    setUploadPercent(5);

    try {
      const signed = await uploadService.fetchSignedUploadPayload();

      setUploadStage('Uploading Crew Logo...');
      setUploadPercent(10);
      const uploadedLogo = await uploadService.uploadMediaToCloudinary(
        logoFile,
        signed,
        (pct) => {
          setUploadPercent(Math.max(10, Math.min(40, Math.round(10 + pct * 0.3))));
        },
      );

      setUploadStage('Uploading Sound-System Proof Video...');
      setUploadPercent(42);
      const uploadedVideo = await uploadService.uploadMediaToCloudinary(
        proofVideoFile,
        signed,
        (pct) => {
          setUploadPercent(Math.max(42, Math.min(94, Math.round(42 + pct * 0.52))));
        },
      );

      setUploadStage('Submitting crew application...');
      setUploadPercent(97);

      await crewService.submitCrewRequest({
        userId,
        provider,
        crewName: parsed.data.crewName,
        crewLocation: parsed.data.crewLocation,
        description: parsed.data.description,
        logoUrl: uploadedLogo.secure_url,
        logoPublicId: uploadedLogo.public_id,
        proofVideoUrl: uploadedVideo.secure_url,
        proofVideoPublicId: uploadedVideo.public_id,
      });

      setUploadPercent(100);
      showSuccess(
        'Crew application submitted',
        `"${parsed.data.crewName}" has been sent for review.`,
      );
      resetForm();
      await loadCrews();
      setSubTab('roster');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Could not submit crew request.';
      setFormError(msg);
      showError('Submission failed', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleReview = async (
    req: CrewRequestRecord,
    status: 'approved' | 'rejected',
  ) => {
    if (!isOwner || !userId || !provider || reviewingId) return;
    setReviewingId(req.id);
    try {
      const updated = await crewService.reviewCrewRequest({
        requestId: req.id,
        status,
        reviewerId: userId,
        reviewerProvider: provider,
        requesterId: req.requester_id,
        requesterProvider: req.requester_provider,
        crewName: req.crew_name,
        crewLocation: req.crew_location,
      });

      setRequests((prev) =>
        prev.map((item) =>
          item.id === req.id
            ? {...item, status: updated.status, reviewed_at: updated.reviewed_at}
            : item,
        ),
      );
      showSuccess(
        status === 'approved' ? 'Crew approved' : 'Crew declined',
        `"${req.crew_name}"`,
      );
    } catch (err) {
      showError('Review update failed', err);
    } finally {
      setReviewingId(null);
    }
  };

  return (
    <section aria-label="Crews" className="mx-auto max-w-4xl space-y-5">
      {/* Page Header & Sub-Tabs */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-zinc-900 dark:text-white">
            Crews
          </h1>
          <p className="mt-0.5 text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Verified Pasifika sound crews and crew applications
          </p>
        </div>
      </div>

      <div
        role="tablist"
        aria-label="Crews sections"
        className={`grid gap-1.5 rounded-2xl border border-zinc-200 bg-zinc-100 p-1.5 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)] ${
          isOwner ? 'grid-cols-3' : 'grid-cols-2'
        }`}
      >
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'roster'}
          onClick={() => setSubTab('roster')}
          className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-3 text-xs font-bold transition-colors whitespace-nowrap sm:text-sm ${
            subTab === 'roster'
              ? 'bg-white text-zinc-900 shadow-sm dark:border dark:border-[#00F0FF]/40 dark:bg-[#090a0f] dark:text-white'
              : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
          }`}
        >
          <ShieldCheck className="h-4 w-4 shrink-0 text-[#00F0FF]" aria-hidden="true" />
          <span>Community Crews</span>
          <span className="font-mono text-[11px] opacity-70">
            ({approvedCrews.length})
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'request'}
          onClick={() => setSubTab('request')}
          className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-3 text-xs font-bold transition-colors whitespace-nowrap sm:text-sm ${
            subTab === 'request'
              ? 'bg-white text-zinc-900 shadow-sm dark:border dark:border-[#FFB800]/45 dark:bg-[#090a0f] dark:text-white'
              : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
          }`}
        >
          <ShieldPlus className="h-4 w-4 shrink-0 text-[#FFB800]" aria-hidden="true" />
          <span>Request a Crew</span>
        </button>

        {isOwner ? (
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'applications'}
            onClick={() => setSubTab('applications')}
            className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-3 text-xs font-bold transition-colors whitespace-nowrap sm:text-sm ${
              subTab === 'applications'
                ? 'bg-white text-zinc-900 shadow-sm dark:border dark:border-[#FFB800]/55 dark:bg-[#090a0f] dark:text-[#FFB800]'
                : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
            }`}
          >
            <Crown className="h-4 w-4 shrink-0 text-[#FFB800]" aria-hidden="true" />
            <span>Crew Applications</span>
            {pendingApplications.length > 0 ? (
              <span className="rounded-md bg-[#FF4D5A] px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-white">
                {pendingApplications.length}
              </span>
            ) : null}
          </button>
        ) : null}
      </div>

      {/* Tab 1: Approved Community Crews */}
      {subTab === 'roster' ? (
        <div className="space-y-4">
          {myPendingRequests.length > 0 ? (
            <div className="rounded-2xl border border-[#FFB800]/45 bg-[#FFB800]/10 p-4">
              <p className="text-xs font-bold text-amber-800 dark:text-[#FFB800]">
                Pending Application: &quot;{myPendingRequests[0].crew_name}&quot; (
                {myPendingRequests[0].crew_location}) — awaiting review
              </p>
            </div>
          ) : null}

          {loading ? (
            <div className="grid gap-4 sm:grid-cols-2">
              {[1, 2].map((i) => (
                <div
                  key={i}
                  className="h-44 animate-pulse rounded-2xl border border-zinc-200 bg-white dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]"
                />
              ))}
            </div>
          ) : loadError ? (
            <div className="rounded-2xl border border-[#FF4D5A]/40 bg-white p-6 text-center dark:bg-[var(--aftloz-surface)]">
              <p className="text-sm font-bold text-zinc-900 dark:text-white">
                Could not load crews
              </p>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                {loadError}
              </p>
            </div>
          ) : approvedCrews.length === 0 ? (
            <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]">
              <ShieldCheck className="mx-auto h-9 w-9 text-[#00F0FF]" aria-hidden="true" />
              <h2 className="mt-3 font-display text-lg font-extrabold text-zinc-900 dark:text-white">
                No verified crews listed yet
              </h2>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                Submit your crew logo and sound-system proof video to get verified.
              </p>
              <button
                type="button"
                onClick={() => setSubTab('request')}
                className="mt-4 inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#FFB800] px-4 text-xs font-extrabold text-[#05080d] hover:brightness-110"
              >
                <ShieldPlus className="h-4 w-4" aria-hidden="true" />
                <span>Request a Crew</span>
              </button>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {approvedCrews.map((crew) => {
                const logoSrc = isSafeHttpUrl(crew.logo_url) ? crew.logo_url! : null;
                const founder = crew.requesterProfile;
                return (
                  <article
                    key={crew.id}
                    className="flex flex-col justify-between rounded-2xl border border-zinc-200 bg-white p-5 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]"
                  >
                    <div>
                      <div className="flex items-start gap-3.5">
                        {logoSrc ? (
                          <img
                            src={logoSrc}
                            alt={`${crew.crew_name} logo`}
                            className="h-14 w-14 shrink-0 rounded-xl border border-zinc-200 object-cover dark:border-zinc-700"
                          />
                        ) : (
                          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-[#FFB800]/40 bg-[#FFB800]/10 text-[#FFB800]">
                            <ShieldCheck className="h-6 w-6" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <h2 className="truncate font-display text-lg font-extrabold text-zinc-900 dark:text-white">
                            {crew.crew_name}
                          </h2>
                          <p className="mt-0.5 flex items-center gap-1 text-xs text-zinc-500 dark:text-zinc-400">
                            <MapPin className="h-3.5 w-3.5 shrink-0 text-[#00F0FF]" />
                            <span className="truncate">{crew.crew_location}</span>
                          </p>
                        </div>
                      </div>

                      {crew.description ? (
                        <p className="mt-3 whitespace-pre-line text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                          {crew.description}
                        </p>
                      ) : null}
                    </div>

                    {founder ? (
                      <div className="mt-4 flex items-center justify-between border-t border-zinc-100 pt-3 dark:border-zinc-800">
                        <button
                          type="button"
                          onClick={(e) => {
                            if (popover) popover.openPopover(founder, e.currentTarget);
                            else if (founder.username) onNavigateToProfile(founder.username);
                          }}
                          className="flex items-center gap-2 text-xs font-semibold text-zinc-700 hover:text-cyan-600 dark:text-zinc-300 dark:hover:text-[#00F0FF]"
                        >
                          <UserAvatar
                            username={founder.username}
                            avatarUrl={founder.avatar_url}
                            size="xs"
                          />
                          <span>@{founder.username ?? 'member'}</span>
                        </button>
                        <span className="rounded-md border border-emerald-500/40 bg-emerald-500/12 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                          Verified
                        </span>
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      {/* Tab 2: Request a Crew Form */}
      {subTab === 'request' ? (
        !userId || !provider ? (
          <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]">
            <ShieldPlus className="mx-auto h-9 w-9 text-[#FFB800]" aria-hidden="true" />
            <h2 className="mt-3 font-display text-lg font-extrabold text-zinc-900 dark:text-white">
              Sign in to Request a Crew
            </h2>
            <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
              Sign in with Discord or Google to submit your crew logo and proof video.
            </p>
            <button
              type="button"
              onClick={() =>
                onOpenSignIn('Sign in with Discord or Google to submit a crew request.')
              }
              className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#00F0FF] px-5 text-xs font-extrabold text-[#05080d] hover:brightness-110"
            >
              <LogIn className="h-4 w-4" aria-hidden="true" />
              <span>Sign In</span>
            </button>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-5 sm:p-6 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]"
          >
            <div>
              <h2 className="font-display text-lg font-extrabold text-zinc-900 dark:text-white">
                Request a Crew
              </h2>
              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                Upload your official crew logo and a short proof video of your sound setup.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="crew-name-input"
                  className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
                >
                  Crew Name <span className="text-[#FF4D5A]">*</span>
                </label>
                <input
                  id="crew-name-input"
                  type="text"
                  maxLength={80}
                  required
                  disabled={submitting}
                  value={crewName}
                  onChange={(e) => setCrewName(e.target.value)}
                  placeholder="Enter your crew name"
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#00F0FF] focus:outline-none disabled:opacity-60 dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-zinc-100 dark:placeholder:text-zinc-500"
                />
              </div>

              <div>
                <label
                  htmlFor="crew-location-input"
                  className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
                >
                  Location <span className="text-[#FF4D5A]">*</span>
                </label>
                <input
                  id="crew-location-input"
                  type="text"
                  maxLength={80}
                  required
                  disabled={submitting}
                  value={crewLocation}
                  onChange={(e) => setCrewLocation(e.target.value)}
                  placeholder="City or region"
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#00F0FF] focus:outline-none disabled:opacity-60 dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-zinc-100 dark:placeholder:text-zinc-500"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="crew-bio-input"
                className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
              >
                Crew Bio / Description
              </label>
              <textarea
                id="crew-bio-input"
                rows={3}
                maxLength={500}
                disabled={submitting}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Tell us about your crew and sound"
                className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#00F0FF] focus:outline-none disabled:opacity-60 dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-zinc-100 dark:placeholder:text-zinc-500"
              />
              <p className="mt-1 text-right font-mono text-[11px] tabular-nums text-zinc-400">
                {description.length}/500
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {/* Mandatory Crew Logo Upload */}
              <div>
                <span className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  Crew Logo (Image) <span className="text-[#FF4D5A]">*</span>
                </span>
                <input
                  ref={logoInputRef}
                  id="crew-logo-upload"
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp,.gif,image/*"
                  disabled={submitting}
                  onChange={handleLogoChange}
                  className="sr-only"
                />
                <label
                  htmlFor="crew-logo-upload"
                  className={`mt-1.5 flex min-h-[116px] cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed p-3 text-center transition-colors ${
                    logoFile
                      ? 'border-[#00F0FF]/65 bg-[#00F0FF]/5'
                      : 'border-zinc-300 bg-zinc-50 hover:border-[#00F0FF]/60 dark:border-zinc-700 dark:bg-[var(--aftloz-bg)]'
                  } ${submitting ? 'pointer-events-none opacity-60' : ''}`}
                >
                  {logoFile && logoPreviewUrl ? (
                    <div className="flex w-full items-center gap-3 text-left">
                      <img
                        src={logoPreviewUrl}
                        alt="Crew logo preview"
                        className="h-14 w-14 shrink-0 rounded-xl border border-zinc-200 object-cover dark:border-zinc-700"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-zinc-900 dark:text-white">
                          {logoFile.name}
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] text-zinc-500">
                          {formatFileSize(logoFile.size)}
                        </p>
                      </div>
                      <span className="text-xs font-semibold text-cyan-600 dark:text-[#00F0FF]">
                        Change
                      </span>
                    </div>
                  ) : (
                    <>
                      <ImageIcon className="h-5 w-5 text-zinc-400" aria-hidden="true" />
                      <span className="mt-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                        Upload Crew Logo
                      </span>
                      <span className="mt-0.5 text-[11px] text-zinc-500">
                        .jpg, .png, .webp, .gif · Max 8 MB
                      </span>
                    </>
                  )}
                </label>
              </div>

              {/* Mandatory Proof Video Upload */}
              <div>
                <span className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  Sound-System Proof Video <span className="text-[#FF4D5A]">*</span>
                </span>
                <input
                  ref={videoInputRef}
                  id="crew-proof-video-upload"
                  type="file"
                  accept=".mp4,.mov,.webm,.m4v,video/*"
                  disabled={submitting}
                  onChange={handleVideoChange}
                  className="sr-only"
                />
                <label
                  htmlFor="crew-proof-video-upload"
                  className={`mt-1.5 flex min-h-[116px] cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed p-3 text-center transition-colors ${
                    proofVideoFile
                      ? 'border-[#FFB800]/65 bg-[#FFB800]/5'
                      : 'border-zinc-300 bg-zinc-50 hover:border-[#FFB800]/60 dark:border-zinc-700 dark:bg-[var(--aftloz-bg)]'
                  } ${submitting ? 'pointer-events-none opacity-60' : ''}`}
                >
                  {proofVideoFile ? (
                    <div className="flex w-full items-center gap-3 text-left">
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#FFB800]/15 text-[#FFB800]">
                        <FileVideo className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-zinc-900 dark:text-white">
                          {proofVideoFile.name}
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] text-zinc-500">
                          {formatFileSize(proofVideoFile.size)}
                        </p>
                      </div>
                      <span className="text-xs font-semibold text-amber-700 dark:text-[#FFB800]">
                        Change
                      </span>
                    </div>
                  ) : (
                    <>
                      <Upload className="h-5 w-5 text-zinc-400" aria-hidden="true" />
                      <span className="mt-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                        Upload Proof Video
                      </span>
                      <span className="mt-0.5 text-[11px] text-zinc-500">
                        .mp4, .mov, .webm, .m4v · Max 35 MB
                      </span>
                    </>
                  )}
                </label>
              </div>
            </div>

            {proofVideoPreviewUrl ? (
              <div className="overflow-hidden rounded-xl border border-zinc-200 bg-black dark:border-zinc-800">
                <video
                  src={proofVideoPreviewUrl}
                  controls
                  playsInline
                  preload="metadata"
                  className="aspect-video w-full object-contain"
                />
              </div>
            ) : null}

            {formError ? (
              <p
                role="alert"
                className="rounded-xl border border-[#FF4D5A]/55 bg-[#FF4D5A]/15 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-200"
              >
                {formError}
              </p>
            ) : null}

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#FFB800] px-5 text-sm font-extrabold text-[#05080d] transition-all hover:brightness-110 disabled:opacity-50"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Submitting... {uploadPercent}%</span>
                  </>
                ) : (
                  <>
                    <ShieldPlus className="h-4 w-4" aria-hidden="true" />
                    <span>Submit Application</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )
      ) : null}

      {/* Tab 3: Owner Crew Applications Review Panel (Strictly role-based is_owner === true) */}
      {subTab === 'applications' && isOwner ? (
        <div className="space-y-4">
          {loading ? (
            <div className="h-40 animate-pulse rounded-2xl border border-zinc-200 bg-white dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]" />
          ) : pendingApplications.length === 0 && reviewedApplications.length === 0 ? (
            <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]">
              <p className="font-display text-base font-bold text-zinc-900 dark:text-white">
                No crew applications yet
              </p>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                Submitted crew requests will appear here with proof video and logo for review.
              </p>
            </div>
          ) : (
            <>
              {pendingApplications.length > 0 ? (
                <div className="space-y-3">
                  <p className="text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-[#FFB800]">
                    Pending Review ({pendingApplications.length})
                  </p>
                  {pendingApplications.map((req) => {
                    const applicant = req.requesterProfile;
                    const logoSrc = isSafeHttpUrl(req.logo_url) ? req.logo_url! : null;
                    const videoSrc = isSafeHttpUrl(req.proof_video_url)
                      ? req.proof_video_url!
                      : null;
                    const busy = reviewingId === req.id;

                    return (
                      <article
                        key={req.id}
                        className="rounded-2xl border border-[#FFB800]/45 bg-white p-5 dark:bg-[var(--aftloz-surface)]"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-4">
                          <div className="flex items-start gap-3.5">
                            {logoSrc ? (
                              <img
                                src={logoSrc}
                                alt={`${req.crew_name} logo`}
                                className="h-16 w-16 shrink-0 rounded-xl border border-zinc-200 object-cover dark:border-zinc-700"
                              />
                            ) : null}
                            <div>
                              <h3 className="font-display text-lg font-extrabold text-zinc-900 dark:text-white">
                                {req.crew_name}
                              </h3>
                              <p className="mt-0.5 flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                                <MapPin className="h-3.5 w-3.5 text-[#00F0FF]" />
                                <span>{req.crew_location}</span>
                                <span>·</span>
                                <span>{formatRelativeTime(req.created_at)}</span>
                              </p>
                              {applicant ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    applicant.username &&
                                    onNavigateToProfile(applicant.username)
                                  }
                                  className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-700 hover:underline dark:text-[#00F0FF]"
                                >
                                  <UserAvatar
                                    username={applicant.username}
                                    avatarUrl={applicant.avatar_url}
                                    size="xs"
                                  />
                                  <span>@{applicant.username ?? 'member'}</span>
                                </button>
                              ) : null}
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleReview(req, 'approved')}
                              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-emerald-500 px-4 text-xs font-extrabold text-white hover:brightness-110 disabled:opacity-50"
                            >
                              {busy ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <Check className="h-4 w-4" />
                              )}
                              <span>Accept</span>
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleReview(req, 'rejected')}
                              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#FF4D5A]/50 bg-[#FF4D5A]/12 px-4 text-xs font-bold text-[#FF4D5A] hover:bg-[#FF4D5A]/20 disabled:opacity-50"
                            >
                              <X className="h-4 w-4" />
                              <span>Decline</span>
                            </button>
                          </div>
                        </div>

                        {req.description ? (
                          <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
                            {req.description}
                          </p>
                        ) : null}

                        {videoSrc ? (
                          <div className="mt-4 overflow-hidden rounded-xl border border-zinc-200 bg-black dark:border-zinc-800">
                            <video
                              src={videoSrc}
                              controls
                              playsInline
                              preload="metadata"
                              className="aspect-video w-full object-contain"
                            />
                          </div>
                        ) : null}
                      </article>
                    );
                  })}
                </div>
              ) : null}

              {reviewedApplications.length > 0 ? (
                <div className="space-y-2.5 pt-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    Reviewed ({reviewedApplications.length})
                  </p>
                  {reviewedApplications.map((req) => (
                    <div
                      key={req.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-white px-4 py-3 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-zinc-900 dark:text-white">
                          {req.crew_name}
                        </p>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400">
                          {req.crew_location} · @{req.requesterProfile?.username ?? 'member'}
                        </p>
                      </div>
                      <span
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-bold capitalize ${
                          req.status === 'approved'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-[#FF4D5A]/15 text-[#FF4D5A]'
                        }`}
                      >
                        {req.status}
                      </span>
                    </div>
                  ))}
                </div>
              ) : null}
            </>
          )}
        </div>
      ) : null}

      {/* Floating Upload Progress Overlay for Crew Media */}
      {submitting ? (
        <div
          role="status"
          aria-live="polite"
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
        >
          <div className="w-full max-w-sm rounded-2xl border border-[#FFB800]/55 bg-[#0f131d] p-6 text-white shadow-2xl">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#FFB800]/15 text-[#FFB800]">
                  <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
                </span>
                <div>
                  <p className="font-display text-sm font-extrabold text-white">
                    {uploadStage || 'Uploading crew media...'}
                  </p>
                  <p className="mt-0.5 text-xs text-zinc-400">
                    Uploading to AFTLOZ
                  </p>
                </div>
              </div>
              <span className="font-mono text-lg font-extrabold tabular-nums text-[#FFB800]">
                {uploadPercent}%
              </span>
            </div>
            <div className="mt-4 h-3 w-full overflow-hidden rounded-full bg-zinc-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#FFB800] to-[#00F0FF] transition-[width] duration-150"
                style={{width: `${uploadPercent}%`}}
              />
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
