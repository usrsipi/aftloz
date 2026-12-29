import {
  AlertTriangle,
  Check,
  ChevronDown,
  Crown,
  Image as ImageIcon,
  LayoutGrid,
  Loader2,
  LogIn,
  MapPin,
  Pencil,
  Rows3,
  ShieldCheck,
  ShieldPlus,
  Trash2,
  Trophy,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react';
import {motion, useReducedMotion} from 'motion/react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import {useToast} from '../../context/ToastContext';
import {SlidingTabPill} from '../layout/MotionPrimitives';
import {UserAvatar} from '../layout/UserAvatar';
import {formatFileSize} from '../../lib/formatters';
import {getDisplayName} from '../../lib/profileDisplay';
import {crewRequestSchema, isSafeHttpUrl} from '../../lib/validation';
import {communityService} from '../../services/communityService';
import {crewService} from '../../services/crewService';
import {uploadService} from '../../services/uploadService';
import type {
  AuthProviderType,
  CrewNameStatus,
  CrewRequestRecord,
  CrewSummary,
  CrewType,
  FeedViewMode,
  Profile,
  ProfileSummary,
} from '../../types/database';
import {CrewEditRequestModal} from './CrewEditRequestModal';
import {DirectEditCrewModal} from './DirectEditCrewModal';

interface CrewsViewProps {
  userId: string | null;
  provider: AuthProviderType | null;
  profile: Profile | null;
  isTimedOut?: boolean;
  onNavigateToProfile?: (username: string) => void;
  onCrewMembershipChanged?: (crew: CrewSummary | null) => void;
  onOpenSignIn: (reason?: string) => void;
  onOpenOwnerHub?: () => void;
}

type CrewsSubTab = 'roster' | 'request';

const CREW_TYPE_OPTIONS: ReadonlyArray<{value: CrewType; label: string}> = [
  {value: 'bass', label: 'Bass Crew'},
  {value: 'siren', label: 'Siren Crew'},
  {value: 'both', label: 'Bass / Siren Crew'},
];

function formatCrewTypeLabel(crewType?: CrewType | null): string {
  if (crewType === 'bass') return 'Bass Crew';
  if (crewType === 'siren') return 'Siren Crew';
  return 'Bass / Siren Crew';
}

function getCrewTypeBadgeClass(_crewType?: CrewType | null): string {
  return 'border-zinc-200/80 bg-zinc-100/80 text-zinc-600 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-zinc-300';
}

export function CrewsView({
  userId,
  provider,
  profile,
  isTimedOut = false,
  onNavigateToProfile,
  onCrewMembershipChanged,
  onOpenSignIn,
  onOpenOwnerHub,
}: CrewsViewProps) {
  const prefersReducedMotion = useReducedMotion();
  const {showError, showSuccess} = useToast();
  const isOwner = profile?.is_owner === true;

  const [subTab, setSubTab] = useState<CrewsSubTab>('roster');
  const [crewViewMode, setCrewViewMode] = useState<FeedViewMode>('grid');
  const [requests, setRequests] = useState<CrewRequestRecord[]>([]);
  const [memberCounts, setMemberCounts] = useState<Record<string, number>>({});
  const [pointsByCrewId, setPointsByCrewId] = useState<Record<string, number>>({});
  const [expandedCrewId, setExpandedCrewId] = useState<string | null>(null);
  const [membersByCrewId, setMembersByCrewId] = useState<Record<string, ProfileSummary[]>>({});
  const [loadingMembersCrewId, setLoadingMembersCrewId] = useState<string | null>(null);
  const [membershipBusyId, setMembershipBusyId] = useState<string | null>(null);
  const [confirmLeaveCrewId, setConfirmLeaveCrewId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Request form state (Image logo only, optional location)
  const [crewName, setCrewName] = useState('');
  const [crewTag, setCrewTag] = useState('');
  const [crewLocation, setCrewLocation] = useState('');
  const [crewType, setCrewType] = useState<CrewType>('both');
  const [description, setDescription] = useState('');
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreviewUrl, setLogoPreviewUrl] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [nameStatus, setNameStatus] = useState<CrewNameStatus>({
    hasPending: false,
    hasApproved: false,
  });
  const [submitting, setSubmitting] = useState(false);
  const [uploadStage, setUploadStage] = useState('');
  const [uploadPercent, setUploadPercent] = useState(0);

  // Member request-edit vs Owner direct edit/delete
  const [editingCrewRequest, setEditingCrewRequest] = useState<CrewRequestRecord | null>(
    null,
  );
  const [directEditingCrew, setDirectEditingCrew] = useState<CrewRequestRecord | null>(
    null,
  );
  const [confirmDeleteCrewId, setConfirmDeleteCrewId] = useState<string | null>(null);
  const [deletingCrewId, setDeletingCrewId] = useState<string | null>(null);

  const logoInputRef = useRef<HTMLInputElement | null>(null);

  const loadCrews = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
      setLoadError(null);
    }
    try {
      const [crewList, counts, leaderboard] = await Promise.all([
        crewService.fetchCrewRequests(),
        crewService.fetchCrewMemberCounts().catch(() => ({})),
        communityService.fetchCrewLeaderboard(50).catch(() => []),
      ]);
      setRequests(crewList);
      setMemberCounts(counts);
      const nextPoints: Record<string, number> = {};
      for (const item of leaderboard) {
        nextPoints[item.crewId] = item.points;
      }
      setPointsByCrewId(nextPoints);
    } catch (err) {
      if (!silent) {
        setLoadError(
          err instanceof Error ? err.message : 'Could not load Community Crew.',
        );
      }
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadCrews(false);
    const unsub = crewService.subscribeToCrewRequests(() => {
      void loadCrews(true);
    });
    return unsub;
  }, [loadCrews]);

  useEffect(() => {
    return () => {
      if (logoPreviewUrl) URL.revokeObjectURL(logoPreviewUrl);
    };
  }, [logoPreviewUrl]);

  useEffect(() => {
    const trimmed = crewName.trim();
    if (subTab !== 'request' || trimmed.length < 2) {
      setNameStatus({hasPending: false, hasApproved: false});
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      void crewService
        .checkCrewNameStatus(trimmed)
        .then((status) => {
          if (!cancelled) setNameStatus(status);
        })
        .catch(() => {
          if (!cancelled) setNameStatus({hasPending: false, hasApproved: false});
        });
    }, 400);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [crewName, subTab]);

  const approvedCrews = useMemo(
    () => requests.filter((r) => r.status === 'approved'),
    [requests],
  );

  const pendingCount = useMemo(
    () => requests.filter((r) => r.status === 'pending').length,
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

  const clearLogo = () => {
    setLogoFile(null);
    if (logoPreviewUrl) URL.revokeObjectURL(logoPreviewUrl);
    setLogoPreviewUrl(null);
    if (logoInputRef.current) logoInputRef.current.value = '';
  };

  const resetForm = () => {
    setCrewName('');
    setCrewTag('');
    setCrewLocation('');
    setCrewType('both');
    setDescription('');
    clearLogo();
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

    if (isTimedOut) {
      showError('Timed out', 'You are currently muted and cannot submit crew applications.');
      return;
    }

    const parsed = crewRequestSchema.safeParse({
      crewName,
      crewTag,
      crewLocation,
      crewType,
      description,
    });

    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message ?? 'Check your crew details.';
      setFormError(msg);
      showError('Check crew details', msg);
      return;
    }

    if (!logoFile) {
      const msg = 'Upload a Crew Logo image.';
      setFormError(msg);
      showError('Logo required', msg);
      return;
    }

    setSubmitting(true);
    setUploadStage('Authorizing logo upload...');
    setUploadPercent(8);

    try {
      const signed = await uploadService.fetchSignedUploadPayload();

      setUploadStage('Uploading Crew Logo...');
      setUploadPercent(15);
      const uploadedLogo = await uploadService.uploadMediaToCloudinary(
        logoFile,
        signed,
        (pct) => {
          setUploadPercent(
            Math.max(15, Math.min(92, Math.round(15 + (pct * 77) / 100))),
          );
        },
      );

      setUploadStage('Submitting crew application...');
      setUploadPercent(96);

      const created = await crewService.submitCrewRequest({
        userId,
        provider,
        crewName: parsed.data.crewName,
        crewTag: parsed.data.crewTag,
        crewLocation: parsed.data.crewLocation,
        crewType: parsed.data.crewType,
        description: parsed.data.description,
        logoUrl: uploadedLogo.secure_url,
        logoPublicId: uploadedLogo.public_id,
      });

      const hydrated: CrewRequestRecord = {
        ...created,
        requesterProfile: profile
          ? {
              id: profile.id,
              provider,
              username: profile.username,
              display_name: profile.display_name,
              avatar_url: profile.avatar_url,
              is_owner: profile.is_owner,
            }
          : null,
      };

      setRequests((prev) =>
        prev.some((item) => item.id === hydrated.id) ? prev : [hydrated, ...prev],
      );

      setUploadPercent(100);
      showSuccess(
        'Crew application submitted',
        `"${parsed.data.crewName}" has been sent for review.`,
      );
      resetForm();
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

  const handleOpenEditRequestModal = (crew: CrewRequestRecord) => {
    if (!userId || !provider) {
      onOpenSignIn('Sign in with Discord or Google to request an edit for a crew.');
      return;
    }
    if (isTimedOut) {
      showError('Timed out', 'You are currently muted.');
      return;
    }
    setEditingCrewRequest(crew);
  };

  const handleDirectDeleteCrew = async (crew: CrewRequestRecord) => {
    if (!isOwner || deletingCrewId) return;
    setDeletingCrewId(crew.id);
    const prev = requests;
    setRequests((curr) => curr.filter((item) => item.id !== crew.id));
    setConfirmDeleteCrewId(null);

    try {
      await crewService.deleteCrewRequests([crew.id]);
      showSuccess('Crew removed', `"${crew.crew_name}" deleted from Crews.`);
    } catch (err) {
      setRequests(prev);
      showError('Could not delete crew', err);
    } finally {
      setDeletingCrewId(null);
    }
  };

  const handleToggleMembership = async (crew: CrewRequestRecord) => {
    if (!userId || !provider) {
      onOpenSignIn('Sign in to join a Community Crew.');
      return;
    }
    if (isTimedOut) {
      showError('Timed out', 'You are currently muted.');
      return;
    }
    if (membershipBusyId) return;

    const isMember = profile?.crew_id === crew.id;
    setMembershipBusyId(crew.id);

    try {
      if (isMember) {
        await crewService.leaveCrew({userId, provider});
        setMemberCounts((prev) => ({
          ...prev,
          [crew.id]: Math.max(0, (prev[crew.id] ?? 1) - 1),
        }));
        onCrewMembershipChanged?.(null);
        showSuccess('Left crew', `You left ${crew.crew_name}.`);
      } else {
        const previousCrewId = profile?.crew_id ?? null;
        const summary = await crewService.joinCrew({
          userId,
          provider,
          crewId: crew.id,
        });
        setMemberCounts((prev) => {
          const next = {...prev};
          if (previousCrewId && next[previousCrewId]) {
            next[previousCrewId] = Math.max(0, next[previousCrewId] - 1);
          }
          next[crew.id] = (next[crew.id] ?? 0) + 1;
          return next;
        });
        onCrewMembershipChanged?.(
          summary ?? {
            id: crew.id,
            crew_name: crew.crew_name,
            logo_url: crew.logo_url ?? null,
            crew_type: crew.crew_type ?? 'both',
          },
        );
        showSuccess('Joined crew', `Welcome to ${crew.crew_name}!`);
      }
    } catch (err) {
      showError('Could not update crew', err);
    } finally {
      setMembershipBusyId(null);
      if (expandedCrewId === crew.id) {
        void crewService
          .fetchCrewMembers(crew.id)
          .then((list) =>
            setMembersByCrewId((prev) => ({...prev, [crew.id]: list})),
          )
          .catch(() => undefined);
      }
    }
  };

  const handleToggleCrewMembers = async (crewId: string) => {
    if (expandedCrewId === crewId) {
      setExpandedCrewId(null);
      return;
    }
    setExpandedCrewId(crewId);
    if (!membersByCrewId[crewId]) {
      setLoadingMembersCrewId(crewId);
      try {
        const list = await crewService.fetchCrewMembers(crewId);
        setMembersByCrewId((prev) => ({...prev, [crewId]: list}));
      } catch {
        setMembersByCrewId((prev) => ({...prev, [crewId]: []}));
      } finally {
        setLoadingMembersCrewId((curr) => (curr === crewId ? null : curr));
      }
    }
  };

  return (
    <section aria-label="Community Crew" className="mx-auto max-w-4xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-extrabold tracking-tight text-zinc-900 dark:text-white">
          Community Crew
        </h1>

        {isOwner && onOpenOwnerHub ? (
          <button
            type="button"
            onClick={onOpenOwnerHub}
            className="inline-flex min-h-[38px] items-center gap-2 rounded-xl border border-zinc-200/80 bg-white px-3.5 text-xs font-semibold text-zinc-800 transition-colors hover:border-zinc-300 dark:border-white/[0.09] dark:bg-[#111114] dark:text-zinc-200 dark:hover:border-white/[0.16]"
          >
            <Crown className="h-3.5 w-3.5 text-[#C9B086]" aria-hidden="true" />
            <span>Manage Requests</span>
            {pendingCount > 0 ? (
              <span className="rounded-md bg-[#C9B086]/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#7A613E] dark:text-[#DFCFAF]">
                {pendingCount}
              </span>
            ) : null}
          </button>
        ) : null}
      </div>

      {/* Main Sub-Tabs */}
      <div
        role="tablist"
        aria-label="Community Crew sections"
        className="aftloz-card grid grid-cols-2 gap-1 rounded-2xl border border-zinc-200/80 bg-zinc-100/90 p-1 dark:border-white/[0.06] dark:bg-[var(--aftloz-surface)]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'roster'}
          onClick={() => setSubTab('roster')}
          className={`relative flex min-h-[38px] items-center justify-center gap-2 rounded-xl px-3 text-xs font-bold transition-colors whitespace-nowrap sm:text-sm ${
            subTab === 'roster'
              ? 'text-zinc-900 dark:text-white'
              : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
          }`}
        >
          {subTab === 'roster' ? (
            <SlidingTabPill
              layoutId="crews-subtab"
              className="rounded-xl bg-white shadow-sm dark:border dark:border-[var(--aftloz-accent-border)] dark:bg-[var(--aftloz-bg)]"
            />
          ) : null}
          <span className="relative z-10 flex items-center gap-2">
            <ShieldCheck className="aftloz-accent-text h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Crew Roster</span>
            {approvedCrews.length > 0 ? (
              <span className="font-mono text-[11px] tabular-nums opacity-70">
                ({approvedCrews.length})
              </span>
            ) : null}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'request'}
          onClick={() => setSubTab('request')}
          className={`relative flex min-h-[38px] items-center justify-center gap-2 rounded-xl px-3 text-xs font-bold transition-colors whitespace-nowrap sm:text-sm ${
            subTab === 'request'
              ? 'text-zinc-900 dark:text-white'
              : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
          }`}
        >
          {subTab === 'request' ? (
            <SlidingTabPill
              layoutId="crews-subtab"
              className="rounded-xl bg-white shadow-sm dark:border dark:border-[#C9B086]/45 dark:bg-[var(--aftloz-bg)]"
            />
          ) : null}
          <span className="relative z-10 flex items-center gap-2">
            <ShieldPlus className="h-4 w-4 shrink-0 text-[#C9B086]" aria-hidden="true" />
            <span>Request a Crew</span>
          </span>
        </button>
      </div>

      {/* Tab 1: Approved Community Crew Roster */}
      {subTab === 'roster' ? (
        <div className="space-y-4">
          {myPendingRequests.length > 0 ? (
            <div className="rounded-2xl border border-[#C9B086]/45 bg-[#C9B086]/10 p-4">
              <p className="text-xs font-bold text-[#7A613E] dark:text-[#C9B086]">
                Pending Review: &quot;{myPendingRequests[0].crew_name}&quot;
                {myPendingRequests[0].crew_location?.trim()
                  ? ` (${myPendingRequests[0].crew_location.trim()})`
                  : ''}
              </p>
            </div>
          ) : null}

          {approvedCrews.length > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Approved Crews ({approvedCrews.length})
              </p>
              <div
                role="group"
                aria-label="Crew view layout"
                className="aftloz-card inline-flex gap-0.5 rounded-xl border border-zinc-200/80 p-1 dark:border-white/[0.08]"
              >
                {(
                  [
                    {id: 'grid' as const, label: 'Grid', icon: LayoutGrid},
                    {id: 'compact' as const, label: 'Compact', icon: Rows3},
                  ] as const
                ).map((mode) => {
                  const active = crewViewMode === mode.id;
                  const ModeIcon = mode.icon;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => setCrewViewMode(mode.id)}
                      aria-pressed={active}
                      className={`relative inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-bold transition-colors ${
                        active
                          ? 'text-zinc-900 dark:text-[var(--aftloz-accent)]'
                          : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                      }`}
                    >
                      {active ? (
                        <SlidingTabPill
                          layoutId="crews-view-mode"
                          className="aftloz-accent-soft border"
                        />
                      ) : null}
                      <span className="relative z-10 inline-flex items-center gap-1.5">
                        <ModeIcon className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{mode.label}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {loading ? (
            <div className="grid gap-4 sm:grid-cols-2">
              {[1, 2].map((i) => (
                <div
                  key={i}
                  className="aftloz-card h-44 animate-pulse rounded-2xl border border-zinc-200/80 dark:border-white/[0.08]"
                />
              ))}
            </div>
          ) : loadError ? (
            <div className="aftloz-card rounded-2xl border border-[#B87A70]/40 p-6 text-center">
              <p className="text-sm font-bold text-zinc-900 dark:text-white">
                Could not load crews
              </p>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                {loadError}
              </p>
            </div>
          ) : approvedCrews.length === 0 ? (
            <div className="aftloz-card rounded-2xl border border-zinc-200/80 p-8 text-center dark:border-white/[0.08]">
              <ShieldCheck className="aftloz-accent-text mx-auto h-9 w-9" aria-hidden="true" />
              <h2 className="mt-3 font-display text-lg font-extrabold text-zinc-900 dark:text-white">
                No crews listed yet
              </h2>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                Be the first to submit a Crew Logo for the roster.
              </p>
              <button
                type="button"
                onClick={() => setSubTab('request')}
                className="aftloz-accent-bg mt-4 inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 text-xs font-extrabold hover:brightness-110"
              >
                <ShieldPlus className="h-4 w-4" aria-hidden="true" />
                <span>Request a Crew</span>
              </button>
            </div>
          ) : (
            <div
              className={
                crewViewMode === 'compact'
                  ? 'space-y-2'
                  : 'grid gap-4 sm:grid-cols-2'
              }
            >
              {approvedCrews.map((crew) => {
                const logoSrc = isSafeHttpUrl(crew.logo_url) ? crew.logo_url! : null;
                const locationText = crew.crew_location?.trim() ?? '';
                const confirmingDelete = confirmDeleteCrewId === crew.id;
                const deletingThis = deletingCrewId === crew.id;
                const isJoined = profile?.crew_id === crew.id;
                const memberCount = memberCounts[crew.id] ?? 0;
                const crewPoints = pointsByCrewId[crew.id] ?? 0;
                const isBusyJoin = membershipBusyId === crew.id;

                if (crewViewMode === 'compact') {
                  return (
                    <motion.article
                      key={crew.id}
                      whileHover={prefersReducedMotion ? undefined : {y: -1}}
                      className={`aftloz-card flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 ${
                        isJoined
                          ? 'border-[var(--aftloz-accent-border)] ring-1 ring-[var(--aftloz-accent-border)]'
                          : 'border-zinc-200/80 dark:border-white/[0.06]'
                      }`}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        {logoSrc ? (
                          <img
                            src={logoSrc}
                            alt={`${crew.crew_name} logo`}
                            className="h-10 w-10 shrink-0 rounded-lg border border-zinc-200 object-cover dark:border-white/[0.1]"
                          />
                        ) : (
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#C9B086]/40 bg-[#C9B086]/10 text-[#C9B086]">
                            <ShieldCheck className="h-5 w-5" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <h2 className="truncate font-display text-sm font-extrabold text-zinc-900 dark:text-white">
                              {crew.crew_name}
                            </h2>
                            {crew.crew_tag ? (
                              <span className="rounded border border-zinc-200/80 bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-wider text-zinc-700 dark:border-white/[0.1] dark:bg-white/[0.06] dark:text-zinc-200">
                                [{crew.crew_tag}]
                              </span>
                            ) : null}
                            <span
                              className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${getCrewTypeBadgeClass(
                                crew.crew_type,
                              )}`}
                            >
                              {formatCrewTypeLabel(crew.crew_type)}
                            </span>
                            {locationText ? (
                              <span className="hidden items-center gap-1 text-[11px] text-zinc-500 sm:inline-flex dark:text-zinc-400">
                                <MapPin className="aftloz-accent-text h-3 w-3" />
                                {locationText}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        {crewPoints > 0 ? (
                          <span className="inline-flex items-center gap-1 rounded-md border border-[#C9B086]/40 bg-[#C9B086]/12 px-2 py-1 font-mono text-[11px] font-extrabold tabular-nums text-[#7A613E] dark:text-[#DFCFAF]">
                            <Trophy className="h-3 w-3 text-[#DFCFAF]" aria-hidden="true" />
                            {crewPoints}
                          </span>
                        ) : null}
                        {memberCount > 0 ? (
                          <span className="inline-flex items-center gap-1 rounded-md border border-zinc-200/80 bg-zinc-50 px-2 py-1 font-mono text-[11px] font-bold tabular-nums text-zinc-600 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-300">
                            <Users className="aftloz-accent-text h-3 w-3" />
                            {memberCount}
                          </span>
                        ) : null}

                        {isJoined && confirmLeaveCrewId === crew.id ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusyJoin}
                              onClick={() => {
                                setConfirmLeaveCrewId(null);
                                void handleToggleMembership(crew);
                              }}
                              title={memberCount <= 1 ? 'You are the last member' : undefined}
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[#8C5249] px-2.5 text-[11px] font-bold text-white hover:brightness-110 disabled:opacity-50"
                            >
                              {isBusyJoin ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : null}
                              <span>{memberCount <= 1 ? 'Leave (Last)' : 'Confirm'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmLeaveCrewId(null)}
                              className="inline-flex min-h-[34px] items-center rounded-lg border border-zinc-200/80 px-2 text-[11px] font-semibold text-zinc-600 hover:bg-zinc-100 dark:border-white/[0.08] dark:text-zinc-300 dark:hover:bg-white/[0.06]"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusyJoin || isTimedOut}
                            onClick={() => {
                              if (isJoined) {
                                setConfirmLeaveCrewId(crew.id);
                              } else {
                                void handleToggleMembership(crew);
                              }
                            }}
                            className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors disabled:opacity-50 ${
                              isJoined
                                ? 'border-zinc-300 bg-zinc-100 text-zinc-800 hover:border-[#B87A70]/40 hover:bg-[#B87A70]/10 hover:text-[#B87A70] dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-zinc-200'
                                : 'border-zinc-900 bg-zinc-900 text-white hover:bg-zinc-800 dark:border-zinc-100 dark:bg-zinc-100 dark:text-[#09090B] dark:hover:bg-white'
                            }`}
                          >
                            {isBusyJoin ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : isJoined ? (
                              <Check className="h-3 w-3" />
                            ) : (
                              <UserPlus className="h-3 w-3" />
                            )}
                            <span>{isJoined ? 'Joined' : 'Join'}</span>
                          </button>
                        )}

                        {isOwner ? (
                          <button
                            type="button"
                            onClick={() => setDirectEditingCrew(crew)}
                            aria-label={`Edit ${crew.crew_name}`}
                            className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg border border-zinc-200/80 bg-zinc-50 text-zinc-600 hover:border-zinc-300 hover:text-zinc-900 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-zinc-300 dark:hover:border-white/[0.16]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                      </div>
                    </motion.article>
                  );
                }

                const isExpanded = expandedCrewId === crew.id;
                const crewMembers = membersByCrewId[crew.id] ?? [];
                const loadingMembers = loadingMembersCrewId === crew.id;

                return (
                  <motion.article
                    key={crew.id}
                    whileHover={prefersReducedMotion ? undefined : {y: -1}}
                    transition={{duration: 0.16}}
                    className={`aftloz-card flex flex-col justify-between rounded-2xl border p-5 transition-colors ${
                      isJoined
                        ? 'border-zinc-300 dark:border-white/[0.18]'
                        : 'border-zinc-200/80 hover:border-zinc-300 dark:border-white/[0.07] dark:hover:border-white/[0.14]'
                    }`}
                  >
                    <div>
                      <div className="flex items-start gap-3.5">
                        {logoSrc ? (
                          <img
                            src={logoSrc}
                            alt={`${crew.crew_name} logo`}
                            loading="lazy"
                            decoding="async"
                            className="h-14 w-14 shrink-0 rounded-xl border border-zinc-200/80 object-cover dark:border-white/[0.08]"
                          />
                        ) : (
                          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-zinc-200/80 bg-zinc-100 text-zinc-500 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-zinc-400">
                            <ShieldCheck className="h-6 w-6" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="truncate font-display text-lg font-bold tracking-tight text-zinc-900 dark:text-white">
                              {crew.crew_name}
                            </h2>
                            {crew.crew_tag ? (
                              <span className="rounded-md border border-zinc-200/80 bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-wider text-zinc-700 dark:border-white/[0.1] dark:bg-white/[0.06] dark:text-zinc-200">
                                [{crew.crew_tag}]
                              </span>
                            ) : null}
                            <span
                              className={`rounded-md border px-2 py-0.5 text-[10px] font-medium ${getCrewTypeBadgeClass(
                                crew.crew_type,
                              )}`}
                            >
                              {formatCrewTypeLabel(crew.crew_type)}
                            </span>
                            {isJoined ? (
                              <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#7A613E] dark:text-[#DFCFAF]">
                                Your Crew
                              </span>
                            ) : null}
                          </div>
                          {locationText ? (
                            <p className="mt-0.5 flex items-center gap-1 text-xs text-zinc-500 dark:text-zinc-400">
                              <MapPin className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                              <span className="truncate">{locationText}</span>
                            </p>
                          ) : null}
                        </div>
                      </div>

                      {crew.description ? (
                        <p className="mt-3 whitespace-pre-line text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                          {crew.description}
                        </p>
                      ) : null}

                      {/* Expandable real member roster */}
                      {isExpanded ? (
                        <div className="mt-4 rounded-xl border border-zinc-200/70 bg-zinc-50/70 p-3 dark:border-white/[0.06] dark:bg-[#09090B]">
                          <p className="mb-2 text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                            Members
                          </p>
                          {loadingMembers ? (
                            <div className="flex items-center gap-2 py-2 text-xs text-zinc-500">
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              <span>Loading members...</span>
                            </div>
                          ) : crewMembers.length === 0 ? (
                            <p className="py-1 text-xs text-zinc-500 dark:text-zinc-400">
                              No members yet. Be the first to join.
                            </p>
                          ) : (
                            <ul className="space-y-1.5">
                              {crewMembers.map((member) => {
                                const memberName = getDisplayName(member, 'Member');
                                const canOpenProfile = Boolean(member.username && onNavigateToProfile);
                                return (
                                  <li key={`${member.id}:${member.provider ?? 'google'}`}>
                                    <button
                                      type="button"
                                      disabled={!canOpenProfile}
                                      onClick={() =>
                                        member.username && onNavigateToProfile?.(member.username)
                                      }
                                      className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-zinc-200/60 disabled:cursor-default disabled:hover:bg-transparent dark:hover:bg-white/[0.05]"
                                    >
                                      <UserAvatar
                                        username={member.username}
                                        avatarUrl={member.avatar_url}
                                        size="xs"
                                        isOwner={member.is_owner === true}
                                      />
                                      <div className="min-w-0 flex-1">
                                        <p className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                                          {memberName}
                                        </p>
                                        {member.username ? (
                                          <p className="truncate font-mono text-[10px] text-zinc-500 dark:text-zinc-400">
                                            @{member.username}
                                          </p>
                                        ) : null}
                                      </div>
                                      {member.is_owner ? (
                                        <Crown className="h-3 w-3 shrink-0 text-[#C9B086]" aria-label="Owner" />
                                      ) : null}
                                    </button>
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                        </div>
                      ) : null}
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200/70 pt-3.5 dark:border-white/[0.06]">
                      <div className="flex flex-wrap items-center gap-2">
                        {crewPoints > 0 ? (
                          <span className="inline-flex items-center gap-1 rounded-lg border border-zinc-200/80 bg-zinc-50 px-2 py-1 font-mono text-[11px] font-semibold tabular-nums text-zinc-700 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-300">
                            <Trophy className="h-3 w-3 text-[#C9B086]" aria-hidden="true" />
                            <span>{crewPoints} pts</span>
                          </span>
                        ) : null}

                        <button
                          type="button"
                          onClick={() => void handleToggleCrewMembers(crew.id)}
                          aria-expanded={isExpanded}
                          className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 font-mono text-[11px] font-medium tabular-nums transition-colors ${
                            isExpanded
                              ? 'border-zinc-300 bg-zinc-100 text-zinc-900 dark:border-white/[0.16] dark:bg-white/[0.08] dark:text-white'
                              : 'border-zinc-200/80 bg-zinc-50 text-zinc-600 hover:border-zinc-300 hover:text-zinc-900 dark:border-white/[0.08] dark:bg-[#09090B] dark:text-zinc-300 dark:hover:border-white/[0.16]'
                          }`}
                        >
                          <Users className="h-3 w-3 opacity-80" aria-hidden="true" />
                          <span>
                            {memberCount} {memberCount === 1 ? 'member' : 'members'}
                          </span>
                          <ChevronDown
                            className={`h-3 w-3 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                            aria-hidden="true"
                          />
                        </button>

                        {isJoined && confirmLeaveCrewId === crew.id ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusyJoin}
                              onClick={() => {
                                setConfirmLeaveCrewId(null);
                                void handleToggleMembership(crew);
                              }}
                              title={memberCount <= 1 ? 'You are the last member in this crew' : undefined}
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[#8C5249] px-2.5 text-[11px] font-bold text-white hover:brightness-110 disabled:opacity-50"
                            >
                              {isBusyJoin ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <UserMinus className="h-3 w-3" />
                              )}
                              <span>{memberCount <= 1 ? 'Leave (Last Member)' : 'Confirm Leave'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmLeaveCrewId(null)}
                              className="inline-flex min-h-[34px] items-center rounded-lg border border-zinc-200/80 px-2.5 text-[11px] font-semibold text-zinc-600 hover:bg-zinc-100 dark:border-white/[0.08] dark:text-zinc-300 dark:hover:bg-white/[0.06]"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusyJoin || isTimedOut}
                            onClick={() => {
                              if (isJoined) {
                                setConfirmLeaveCrewId(crew.id);
                              } else {
                                void handleToggleMembership(crew);
                              }
                            }}
                            className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-3 text-[11px] font-semibold transition-colors disabled:opacity-50 ${
                              isJoined
                                ? 'border-zinc-300 bg-zinc-100 text-zinc-800 hover:border-[#B87A70]/40 hover:bg-[#B87A70]/10 hover:text-[#B87A70] dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-zinc-200'
                                : 'border-zinc-900 bg-zinc-900 text-white hover:bg-zinc-800 dark:border-zinc-100 dark:bg-zinc-100 dark:text-[#09090B] dark:hover:bg-white'
                            }`}
                          >
                            {isBusyJoin ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : isJoined ? (
                              <UserMinus className="h-3 w-3" />
                            ) : (
                              <UserPlus className="h-3 w-3" />
                            )}
                            <span>{isJoined ? 'Leave Crew' : 'Join Crew'}</span>
                          </button>
                        )}
                      </div>

                      {isOwner ? (
                        confirmingDelete ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={deletingThis}
                              onClick={() => void handleDirectDeleteCrew(crew)}
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[#8C5249] px-2.5 text-[11px] font-bold text-white hover:brightness-110 disabled:opacity-50"
                            >
                              {deletingThis ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Trash2 className="h-3 w-3" />
                              )}
                              <span>Confirm</span>
                            </button>
                            <button
                              type="button"
                              disabled={deletingThis}
                              onClick={() => setConfirmDeleteCrewId(null)}
                              className="min-h-[34px] rounded-lg px-2 text-[11px] font-semibold text-zinc-500 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-white/[0.06]"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setDirectEditingCrew(crew)}
                              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-zinc-200/80 bg-zinc-50 px-2.5 text-[11px] font-semibold text-zinc-700 transition-colors hover:border-zinc-300 hover:text-zinc-900 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-zinc-300 dark:hover:border-white/[0.16] dark:hover:text-white"
                            >
                              <Pencil className="h-3 w-3" aria-hidden="true" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteCrewId(crew.id)}
                              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-zinc-200/80 bg-zinc-50 px-2.5 text-[11px] font-semibold text-zinc-500 transition-colors hover:border-[#B87A70]/40 hover:bg-[#B87A70]/10 hover:text-[#B87A70] dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-zinc-400"
                            >
                              <Trash2 className="h-3 w-3" aria-hidden="true" />
                              <span>Delete</span>
                            </button>
                          </div>
                        )
                      ) : (
                        <button
                          type="button"
                          disabled={isTimedOut}
                          onClick={() => handleOpenEditRequestModal(crew)}
                          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-zinc-200/80 px-2.5 text-[11px] font-medium text-zinc-600 transition-colors hover:border-zinc-300 hover:text-zinc-900 disabled:opacity-50 dark:border-white/[0.08] dark:text-zinc-300 dark:hover:border-white/[0.16] dark:hover:text-white"
                        >
                          <Pencil className="h-3 w-3" aria-hidden="true" />
                          <span>Request Edit</span>
                        </button>
                      )}
                    </div>
                  </motion.article>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      {/* Tab 2: Request a Crew Form (Image Logo Only, Optional Location) */}
      {subTab === 'request' ? (
        !userId || !provider ? (
          <div className="aftloz-card rounded-2xl border border-zinc-200/80 p-8 text-center dark:border-white/[0.08]">
            <ShieldPlus className="aftloz-accent-text mx-auto h-8 w-8" aria-hidden="true" />
            <h2 className="mt-3 font-display text-lg font-bold text-zinc-900 dark:text-white">
              Sign in to Request a Crew
            </h2>
            <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
              Submit your crew details for review.
            </p>
            <button
              type="button"
              onClick={() =>
                onOpenSignIn('Sign in with Discord or Google to submit a crew request.')
              }
              className="aftloz-accent-bg mt-4 inline-flex min-h-[42px] items-center gap-2 rounded-xl px-5 text-xs font-bold hover:brightness-105"
            >
              <LogIn className="h-4 w-4" aria-hidden="true" />
              <span>Sign In</span>
            </button>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="aftloz-card space-y-4 rounded-2xl border border-zinc-200/80 p-5 sm:p-6 dark:border-white/[0.08]"
          >
            <div>
              <h2 className="font-display text-base font-bold text-zinc-900 dark:text-white">
                Request a Crew
              </h2>
              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                Submit your crew name, type, and logo image.
              </p>
            </div>

            <div className="grid gap-3.5 sm:grid-cols-3">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="crew-name-input"
                    className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Crew Name
                  </label>
                  <span className="font-mono text-[10px] tabular-nums text-zinc-400 dark:text-zinc-500">
                    {crewName.length}/80
                  </span>
                </div>
                <input
                  id="crew-name-input"
                  type="text"
                  maxLength={80}
                  required
                  disabled={submitting}
                  value={crewName}
                  onChange={(e) => setCrewName(e.target.value)}
                  placeholder="Crew name"
                  className="mt-1.5 min-h-[42px] w-full rounded-xl border border-zinc-200/80 bg-zinc-50 px-3.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[var(--aftloz-accent)] focus:outline-none disabled:opacity-60 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-100 dark:placeholder:text-[#a1a1aa]"
                />
              </div>

              <div>
                <label
                  htmlFor="crew-tag-input"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Crew Tag{' '}
                  <span className="font-normal text-zinc-400">(Optional, 2-5)</span>
                </label>
                <input
                  id="crew-tag-input"
                  type="text"
                  maxLength={5}
                  disabled={submitting}
                  value={crewTag}
                  onChange={(e) =>
                    setCrewTag(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                  }
                  placeholder="AFT"
                  className="mt-1.5 min-h-[42px] w-full rounded-xl border border-zinc-200/80 bg-zinc-50 px-3.5 font-mono text-sm uppercase tracking-wider text-zinc-900 placeholder:text-zinc-400 focus:border-[var(--aftloz-accent)] focus:outline-none disabled:opacity-60 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-100 dark:placeholder:text-[#a1a1aa]"
                />
              </div>

              <div>
                <label
                  htmlFor="crew-location-input"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Location{' '}
                  <span className="font-normal text-zinc-400">(Optional)</span>
                </label>
                <input
                  id="crew-location-input"
                  type="text"
                  maxLength={80}
                  disabled={submitting}
                  value={crewLocation}
                  onChange={(e) => setCrewLocation(e.target.value)}
                  placeholder="City or area"
                  className="mt-1.5 min-h-[42px] w-full rounded-xl border border-zinc-200/80 bg-zinc-50 px-3.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[var(--aftloz-accent)] focus:outline-none disabled:opacity-60 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-100 dark:placeholder:text-[#a1a1aa]"
                />
              </div>
            </div>

            {nameStatus.hasPending || nameStatus.hasApproved ? (
              <div
                role="status"
                className="aftloz-accent-soft flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs"
              >
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <p className="leading-relaxed">
                  A crew named &quot;{crewName.trim()}&quot; is{' '}
                  {nameStatus.hasApproved && nameStatus.hasPending
                    ? 'already listed and has a pending application'
                    : nameStatus.hasApproved
                      ? 'already listed in Community Crews'
                      : 'already pending review'}
                  .
                </p>
              </div>
            ) : null}

            <div>
              <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Crew Type
              </span>
              <div
                role="radiogroup"
                aria-label="Crew Type"
                className="mt-1.5 grid grid-cols-3 gap-2"
              >
                {CREW_TYPE_OPTIONS.map((opt) => {
                  const selected = crewType === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      disabled={submitting}
                      onClick={() => setCrewType(opt.value)}
                      className={`min-h-[40px] rounded-xl border px-3 text-xs font-semibold transition-colors ${
                        selected
                          ? 'aftloz-accent-soft'
                          : 'border-zinc-200/80 bg-zinc-50 text-zinc-600 hover:border-zinc-300 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-400 dark:hover:border-white/[0.14]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label
                  htmlFor="crew-bio-input"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  About
                </label>
                <span className="font-mono text-[10px] tabular-nums text-zinc-400">
                  {description.length}/500
                </span>
              </div>
              <textarea
                id="crew-bio-input"
                rows={3}
                maxLength={500}
                disabled={submitting}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Tell the community about your crew"
                className="mt-1.5 w-full rounded-xl border border-zinc-200/80 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[var(--aftloz-accent)] focus:outline-none disabled:opacity-60 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-100 dark:placeholder:text-[#a1a1aa]"
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Crew Logo
                </span>
                {logoFile ? (
                  <button
                    type="button"
                    onClick={clearLogo}
                    className="text-[11px] font-semibold text-[#B87A70] hover:underline"
                  >
                    Remove
                  </button>
                ) : null}
              </div>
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
                className={`mt-1.5 flex min-h-[68px] cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-2.5 transition-colors ${
                  logoFile
                    ? 'border-[var(--aftloz-accent-border)] bg-[var(--aftloz-accent-soft)]'
                    : 'border-zinc-200/80 bg-zinc-50 hover:border-[var(--aftloz-accent-border)] dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)]'
                } ${submitting ? 'pointer-events-none opacity-60' : ''}`}
              >
                {logoFile && logoPreviewUrl ? (
                  <div className="flex w-full items-center gap-3 text-left">
                    <img
                      src={logoPreviewUrl}
                      alt="Crew logo preview"
                      className="h-12 w-12 shrink-0 rounded-lg border border-zinc-200/80 object-cover dark:border-white/[0.08]"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-zinc-900 dark:text-white">
                        {logoFile.name}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] text-zinc-500">
                        {formatFileSize(logoFile.size)}
                      </p>
                    </div>
                    <span className="aftloz-accent-text text-xs font-semibold">
                      Change
                    </span>
                  </div>
                ) : (
                  <>
                    <div className="aftloz-accent-soft flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border">
                      <ImageIcon className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1 text-left">
                      <p className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                        Upload Crew Logo
                      </p>
                      <p className="text-[11px] text-zinc-500">
                        .jpg, .png, .webp, .gif · Max 8 MB
                      </p>
                    </div>
                  </>
                )}
              </label>
            </div>

            {formError ? (
              <p
                role="alert"
                className="rounded-xl border border-[#B87A70]/45 bg-[#B87A70]/10 px-3.5 py-2.5 text-xs font-medium text-[#8C5249] dark:text-[#D19E95]"
              >
                {formError}
              </p>
            ) : null}

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={
                  submitting ||
                  crewName.trim().length < 2 ||
                  description.trim().length < 1 ||
                  !logoFile
                }
                className="aftloz-accent-bg inline-flex min-h-[42px] items-center gap-2 rounded-xl px-5 text-sm font-bold transition-all hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-45"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Submitting {uploadPercent}%</span>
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

      {/* Member Request Edit Modal */}
      {editingCrewRequest && userId && provider ? (
        <CrewEditRequestModal
          crew={editingCrewRequest}
          userId={userId}
          provider={provider}
          onClose={() => setEditingCrewRequest(null)}
          onSubmitted={() => undefined}
        />
      ) : null}

      {/* Owner Direct Edit Crew Modal */}
      {directEditingCrew && isOwner ? (
        <DirectEditCrewModal
          crew={directEditingCrew}
          onClose={() => setDirectEditingCrew(null)}
          onSaved={(updated) => {
            setRequests((prev) =>
              prev.map((item) => (item.id === updated.id ? updated : item)),
            );
          }}
        />
      ) : null}

      {/* Floating Upload Progress Overlay for Crew Logo */}
      {submitting ? (
        <div
          role="status"
          aria-live="polite"
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4"
        >
          <div className="aftloz-card w-full max-w-sm rounded-2xl border border-[var(--aftloz-accent-border)] p-6 text-zinc-900 shadow-2xl dark:text-white">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="aftloz-accent-soft flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border">
                  <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                </span>
                <div>
                  <p className="font-display text-sm font-bold">
                    {uploadStage || 'Uploading crew logo...'}
                  </p>
                  <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                    Uploading to Aftloz
                  </p>
                </div>
              </div>
              <span className="aftloz-accent-text font-mono text-lg font-bold tabular-nums">
                {uploadPercent}%
              </span>
            </div>
            <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-white/[0.08]">
              <div
                className="h-full rounded-full bg-[var(--aftloz-accent)] transition-[width] duration-150"
                style={{width: `${uploadPercent}%`}}
              />
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
