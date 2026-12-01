import {
  AlertTriangle,
  Check,
  CheckSquare,
  Crown,
  Image as ImageIcon,
  Loader2,
  LogIn,
  MapPin,
  Pencil,
  ShieldCheck,
  ShieldPlus,
  Square,
  Trash2,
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
import {useToast} from '../../context/ToastContext';
import {formatFileSize, formatRelativeTime} from '../../lib/formatters';
import {crewRequestSchema, isSafeHttpUrl} from '../../lib/validation';
import {
  crewService,
  formatCrewEditFieldLabel,
} from '../../services/crewService';
import {uploadService} from '../../services/uploadService';
import type {
  AuthProviderType,
  CrewEditRequestRecord,
  CrewNameStatus,
  CrewRequestRecord,
  CrewType,
  Profile,
} from '../../types/database';
import {UserAvatar} from '../layout/UserAvatar';
import {CrewEditRequestModal} from './CrewEditRequestModal';

interface CrewsViewProps {
  userId: string | null;
  provider: AuthProviderType | null;
  profile: Profile | null;
  onNavigateToProfile: (username: string) => void;
  onOpenSignIn: (reason?: string) => void;
}

type CrewsSubTab = 'roster' | 'request' | 'applications';
type OwnerReviewTab = 'pending' | 'approved' | 'rejected';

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

function getCrewTypeBadgeClass(crewType?: CrewType | null): string {
  if (crewType === 'bass') {
    return 'border-[#00F0FF]/40 bg-[#00F0FF]/10 text-cyan-700 dark:text-[#00F0FF]';
  }
  if (crewType === 'siren') {
    return 'border-[#FFB800]/45 bg-[#FFB800]/12 text-amber-700 dark:text-[#FFB800]';
  }
  return 'border-purple-500/40 bg-purple-500/12 text-purple-700 dark:text-purple-300';
}

export function CrewsView({
  userId,
  provider,
  profile,
  onNavigateToProfile,
  onOpenSignIn,
}: CrewsViewProps) {
  const {showError, showSuccess} = useToast();
  const isOwner = profile?.is_owner === true;

  const [subTab, setSubTab] = useState<CrewsSubTab>('roster');
  const [ownerTab, setOwnerTab] = useState<OwnerReviewTab>('pending');
  const [requests, setRequests] = useState<CrewRequestRecord[]>([]);
  const [editRequests, setEditRequests] = useState<CrewEditRequestRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Request form state (Image logo only, optional location)
  const [crewName, setCrewName] = useState('');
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

  // Crew edit modal
  const [editingCrew, setEditingCrew] = useState<CrewRequestRecord | null>(null);

  // Owner review & bulk delete state
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [reviewingEditId, setReviewingEditId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [deletingIds, setDeletingIds] = useState(false);
  const [confirmDeleteAllTab, setConfirmDeleteAllTab] = useState<
    'approved' | 'rejected' | null
  >(null);

  const logoInputRef = useRef<HTMLInputElement | null>(null);

  const loadCrews = useCallback(
    async (silent = false) => {
      if (!silent) {
        setLoading(true);
        setLoadError(null);
      }
      try {
        const [crewList, editList] = await Promise.all([
          crewService.fetchCrewRequests(),
          userId ? crewService.fetchCrewEditRequests().catch(() => []) : Promise.resolve([]),
        ]);
        setRequests(crewList);
        setEditRequests(editList);
      } catch (err) {
        if (!silent) {
          setLoadError(
            err instanceof Error ? err.message : 'Could not load crew directory.',
          );
        }
      } finally {
        if (!silent) {
          setLoading(false);
        }
      }
    },
    [userId],
  );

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

  const pendingApplications = useMemo(
    () => requests.filter((r) => r.status === 'pending'),
    [requests],
  );

  const rejectedApplications = useMemo(
    () => requests.filter((r) => r.status === 'rejected'),
    [requests],
  );

  const pendingEditRequests = useMemo(
    () => editRequests.filter((e) => e.status === 'pending'),
    [editRequests],
  );

  const reviewedEditRequests = useMemo(
    () =>
      editRequests.filter((e) =>
        ownerTab === 'approved'
          ? e.status === 'approved'
          : ownerTab === 'rejected'
            ? e.status === 'rejected'
            : false,
      ),
    [editRequests, ownerTab],
  );

  const duplicateCrewNames = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of [...pendingApplications, ...approvedCrews]) {
      const normalized = r.crew_name.trim().toLowerCase();
      if (!normalized) continue;
      counts.set(normalized, (counts.get(normalized) ?? 0) + 1);
    }
    const dupes = new Set<string>();
    for (const [name, count] of counts.entries()) {
      if (count > 1) dupes.add(name);
    }
    return dupes;
  }, [pendingApplications, approvedCrews]);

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

  const activeManageList = useMemo(() => {
    if (ownerTab === 'approved') return approvedCrews;
    if (ownerTab === 'rejected') return rejectedApplications;
    return pendingApplications;
  }, [ownerTab, approvedCrews, rejectedApplications, pendingApplications]);

  const selectedInActiveTab = useMemo(() => {
    const activeSet = new Set(activeManageList.map((item) => item.id));
    return Array.from(selectedIds).filter((id) => activeSet.has(id));
  }, [activeManageList, selectedIds]);

  const totalPendingCount = pendingApplications.length + pendingEditRequests.length;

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

    const parsed = crewRequestSchema.safeParse({
      crewName,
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

  const handleReview = async (
    req: CrewRequestRecord,
    status: 'approved' | 'rejected',
  ) => {
    if (!isOwner || !userId || !provider || reviewingId) return;
    setReviewingId(req.id);
    const previous = requests;

    setRequests((prev) =>
      prev.map((item) =>
        item.id === req.id
          ? {...item, status, reviewed_at: new Date().toISOString()}
          : item,
      ),
    );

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
      setRequests(previous);
      showError('Review update failed', err);
    } finally {
      setReviewingId(null);
    }
  };

  const handleReviewEditRequest = async (
    editReq: CrewEditRequestRecord,
    status: 'approved' | 'rejected',
  ) => {
    if (!isOwner || !userId || !provider || reviewingEditId) return;
    setReviewingEditId(editReq.id);
    const prevEdits = editRequests;

    setEditRequests((prev) =>
      prev.map((item) =>
        item.id === editReq.id
          ? {...item, status, reviewed_at: new Date().toISOString()}
          : item,
      ),
    );

    try {
      const updated = await crewService.reviewCrewEditRequest({
        editRequest: editReq,
        status,
        reviewerId: userId,
        reviewerProvider: provider,
      });

      setEditRequests((prev) =>
        prev.map((item) =>
          item.id === editReq.id
            ? {...item, status: updated.status, reviewed_at: updated.reviewed_at}
            : item,
        ),
      );

      if (status === 'approved') {
        void loadCrews(true);
      }

      showSuccess(
        status === 'approved' ? 'Edit applied' : 'Edit declined',
        `"${editReq.crew_name}"`,
      );
    } catch (err) {
      setEditRequests(prevEdits);
      showError('Edit review failed', err);
    } finally {
      setReviewingEditId(null);
    }
  };

  const toggleSelectId = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllInActiveTab = () => {
    const ids = activeManageList.map((item) => item.id);
    const allSelected = ids.length > 0 && ids.every((id) => selectedIds.has(id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allSelected) {
        for (const id of ids) next.delete(id);
      } else {
        for (const id of ids) next.add(id);
      }
      return next;
    });
  };

  const handleDeleteIds = async (idsToDelete: string[], label: string) => {
    if (!isOwner || idsToDelete.length === 0 || deletingIds) return;
    setDeletingIds(true);
    const deleteSet = new Set(idsToDelete);
    const previous = requests;

    setRequests((prev) => prev.filter((item) => !deleteSet.has(item.id)));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const id of idsToDelete) next.delete(id);
      return next;
    });
    setConfirmDeleteAllTab(null);

    try {
      await crewService.deleteCrewRequests(idsToDelete);
      showSuccess('Deleted', label);
    } catch (err) {
      setRequests(previous);
      showError('Delete failed', err);
    } finally {
      setDeletingIds(false);
    }
  };

  const handleDeleteEditRequest = async (id: string) => {
    if (!isOwner || deletingIds) return;
    const prevEdits = editRequests;
    setEditRequests((prev) => prev.filter((item) => item.id !== id));
    try {
      await crewService.deleteCrewEditRequests([id]);
      showSuccess('Edit request removed');
    } catch (err) {
      setEditRequests(prevEdits);
      showError('Could not remove edit request', err);
    }
  };

  const handleOpenEditRequestModal = (crew: CrewRequestRecord) => {
    if (!userId || !provider) {
      onOpenSignIn('Sign in with Discord or Google to request an edit for a crew.');
      return;
    }
    setEditingCrew(crew);
  };

  return (
    <section aria-label="Crews" className="mx-auto max-w-4xl space-y-5">
      <div>
        <h1 className="font-display text-2xl font-extrabold tracking-tight text-zinc-900 dark:text-white">
          Crews
        </h1>
        <p className="mt-0.5 text-xs font-medium text-zinc-500 dark:text-zinc-400">
          Verified Pasifika sound crews and crew applications
        </p>
      </div>

      {/* Main Sub-Tabs */}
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
          <span className="font-mono text-[11px] tabular-nums opacity-70">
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
            {totalPendingCount > 0 ? (
              <span className="rounded-md bg-[#FF4D5A] px-1.5 py-0.5 font-mono text-[10px] font-extrabold tabular-nums text-white">
                {totalPendingCount}
              </span>
            ) : null}
          </button>
        ) : null}
      </div>

      {/* Tab 1: Approved Community Crews (no owner display, optional location, Request Edit button) */}
      {subTab === 'roster' ? (
        <div className="space-y-4">
          {myPendingRequests.length > 0 ? (
            <div className="rounded-2xl border border-[#FFB800]/45 bg-[#FFB800]/10 p-4">
              <p className="text-xs font-bold text-amber-800 dark:text-[#FFB800]">
                Pending Application: &quot;{myPendingRequests[0].crew_name}&quot;
                {myPendingRequests[0].crew_location?.trim()
                  ? ` (${myPendingRequests[0].crew_location.trim()})`
                  : ''}{' '}
                — awaiting review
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
                Submit a Crew Logo to get your crew listed in the roster.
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
                const locationText = crew.crew_location?.trim() ?? '';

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
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="truncate font-display text-lg font-extrabold text-zinc-900 dark:text-white">
                              {crew.crew_name}
                            </h2>
                            <span
                              className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${getCrewTypeBadgeClass(
                                crew.crew_type,
                              )}`}
                            >
                              {formatCrewTypeLabel(crew.crew_type)}
                            </span>
                          </div>
                          {locationText ? (
                            <p className="mt-0.5 flex items-center gap-1 text-xs text-zinc-500 dark:text-zinc-400">
                              <MapPin className="h-3.5 w-3.5 shrink-0 text-[#00F0FF]" />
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
                    </div>

                    <div className="mt-4 flex items-center justify-between border-t border-zinc-100 pt-3 dark:border-zinc-800">
                      <span className="rounded-md border border-emerald-500/40 bg-emerald-500/12 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                        Verified
                      </span>
                      <button
                        type="button"
                        onClick={() => handleOpenEditRequestModal(crew)}
                        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-zinc-200 px-2.5 text-[11px] font-semibold text-zinc-600 transition-colors hover:border-[#00F0FF]/50 hover:text-cyan-700 dark:border-zinc-700 dark:text-zinc-300 dark:hover:text-[#00F0FF]"
                      >
                        <Pencil className="h-3 w-3" aria-hidden="true" />
                        <span>Request Edit</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      {/* Tab 2: Request a Crew Form (Image Logo Only, Optional Location) */}
      {subTab === 'request' ? (
        !userId || !provider ? (
          <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]">
            <ShieldPlus className="mx-auto h-9 w-9 text-[#FFB800]" aria-hidden="true" />
            <h2 className="mt-3 font-display text-lg font-extrabold text-zinc-900 dark:text-white">
              Sign in to Request a Crew
            </h2>
            <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
              Sign in with Discord or Google to submit your crew application.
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
                Upload your Crew Logo image to apply for the community roster.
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
                  placeholder="Crew name"
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#00F0FF] focus:outline-none disabled:opacity-60 dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-zinc-100 dark:placeholder:text-zinc-500"
                />
              </div>

              <div>
                <label
                  htmlFor="crew-location-input"
                  className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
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
                  placeholder="City or area (optional)"
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#00F0FF] focus:outline-none disabled:opacity-60 dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-zinc-100 dark:placeholder:text-zinc-500"
                />
              </div>
            </div>

            {nameStatus.hasPending || nameStatus.hasApproved ? (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-xl border border-[#FFB800]/55 bg-[#FFB800]/12 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200"
              >
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#FFB800]"
                  aria-hidden="true"
                />
                <p className="leading-relaxed">
                  Heads up: A crew named &quot;{crewName.trim()}&quot; is{' '}
                  {nameStatus.hasApproved && nameStatus.hasPending
                    ? 'already listed and has a pending application'
                    : nameStatus.hasApproved
                      ? 'already listed in Community Crews'
                      : 'already pending review'}
                  . You can still submit if yours is a separate crew.
                </p>
              </div>
            ) : null}

            {/* Crew Type 3-Choice Selector */}
            <div>
              <span className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                Crew Type <span className="text-[#FF4D5A]">*</span>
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
                      className={`min-h-[44px] rounded-xl border px-3 text-xs font-bold transition-colors ${
                        selected
                          ? 'border-[#00F0FF] bg-[#00F0FF]/15 text-cyan-800 dark:text-[#00F0FF]'
                          : 'border-zinc-200 bg-zinc-50 text-zinc-600 hover:border-zinc-300 dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-zinc-400 dark:hover:border-zinc-700'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label
                htmlFor="crew-bio-input"
                className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
              >
                Tell us about your crew
              </label>
              <textarea
                id="crew-bio-input"
                rows={3}
                maxLength={500}
                disabled={submitting}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Tell us about your crew"
                className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#00F0FF] focus:outline-none disabled:opacity-60 dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-zinc-100 dark:placeholder:text-zinc-500"
              />
              <p className="mt-1 text-right font-mono text-[11px] tabular-nums text-zinc-400">
                {description.length}/500
              </p>
            </div>

            {/* Image Logo Upload Only */}
            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  Crew Logo (Image) <span className="text-[#FF4D5A]">*</span>
                </span>
                {logoFile ? (
                  <button
                    type="button"
                    onClick={clearLogo}
                    className="text-[11px] font-semibold text-zinc-500 hover:text-[#FF4D5A]"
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

      {/* Tab 3: Owner Crew Management Dashboard (is_owner === true) */}
      {subTab === 'applications' && isOwner ? (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-zinc-200 bg-zinc-100 p-1.5 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]">
            <button
              type="button"
              onClick={() => {
                setOwnerTab('pending');
                setConfirmDeleteAllTab(null);
              }}
              className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-bold transition-colors ${
                ownerTab === 'pending'
                  ? 'border border-[#FFB800]/55 bg-[#FFB800]/15 text-amber-800 dark:text-[#FFB800]'
                  : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
              }`}
            >
              <span>Pending</span>
              <span className="font-mono text-[11px] tabular-nums">
                ({totalPendingCount})
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setOwnerTab('approved');
                setConfirmDeleteAllTab(null);
              }}
              className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-bold transition-colors ${
                ownerTab === 'approved'
                  ? 'border border-emerald-500/55 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
              }`}
            >
              <span>Accepted</span>
              <span className="font-mono text-[11px] tabular-nums">
                ({approvedCrews.length})
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setOwnerTab('rejected');
                setConfirmDeleteAllTab(null);
              }}
              className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-bold transition-colors ${
                ownerTab === 'rejected'
                  ? 'border border-[#FF4D5A]/55 bg-[#FF4D5A]/15 text-[#FF4D5A]'
                  : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
              }`}
            >
              <span>Rejected</span>
              <span className="font-mono text-[11px] tabular-nums">
                ({rejectedApplications.length})
              </span>
            </button>
          </div>

          {loading ? (
            <div className="h-40 animate-pulse rounded-2xl border border-zinc-200 bg-white dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]" />
          ) : ownerTab === 'pending' ? (
            totalPendingCount === 0 ? (
              <div className="rounded-2xl border border-[#FFB800]/35 bg-white p-8 text-center dark:bg-[var(--aftloz-surface)]">
                <p className="font-display text-base font-bold text-zinc-900 dark:text-white">
                  No pending crew requests
                </p>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                  New applications and crew edit requests appear here for review.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {/* Pending Crew Edit Requests */}
                {pendingEditRequests.length > 0 ? (
                  <div className="space-y-3">
                    <p className="text-xs font-bold uppercase tracking-wider text-cyan-700 dark:text-[#00F0FF]">
                      Crew Edit Requests ({pendingEditRequests.length})
                    </p>
                    {pendingEditRequests.map((editReq) => {
                      const applicant = editReq.requesterProfile;
                      const busy = reviewingEditId === editReq.id;
                      const proposedLogoSrc = isSafeHttpUrl(editReq.proposed_logo_url)
                        ? editReq.proposed_logo_url!
                        : null;

                      return (
                        <article
                          key={editReq.id}
                          className="rounded-2xl border border-[#00F0FF]/45 bg-white p-5 dark:bg-[var(--aftloz-surface)]"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-4">
                            <div className="flex items-start gap-3.5">
                              {proposedLogoSrc ? (
                                <img
                                  src={proposedLogoSrc}
                                  alt={`Proposed logo for ${editReq.crew_name}`}
                                  className="h-16 w-16 shrink-0 rounded-xl border border-[#00F0FF]/50 object-cover"
                                />
                              ) : null}

                              <div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="inline-flex items-center gap-1 rounded-md border border-[#00F0FF]/55 bg-[#00F0FF]/15 px-2 py-0.5 text-[10px] font-extrabold uppercase text-cyan-800 dark:text-[#00F0FF]">
                                    <Pencil className="h-2.5 w-2.5" aria-hidden="true" />
                                    <span>Edit Request</span>
                                  </span>
                                  <h3 className="font-display text-lg font-extrabold text-zinc-900 dark:text-white">
                                    {editReq.crew_name}
                                  </h3>
                                  <span className="rounded-md border border-zinc-200 bg-zinc-100 px-2 py-0.5 text-[10px] font-bold text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                                    {formatCrewEditFieldLabel(editReq.edit_field)}
                                  </span>
                                </div>

                                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                                  Requested {formatRelativeTime(editReq.created_at)}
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
                                onClick={() =>
                                  void handleReviewEditRequest(editReq, 'approved')
                                }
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
                                onClick={() =>
                                  void handleReviewEditRequest(editReq, 'rejected')
                                }
                                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#FF4D5A]/50 bg-[#FF4D5A]/12 px-4 text-xs font-bold text-[#FF4D5A] hover:bg-[#FF4D5A]/20 disabled:opacity-50"
                              >
                                <X className="h-4 w-4" />
                                <span>Decline</span>
                              </button>
                            </div>
                          </div>

                          <div className="mt-3 space-y-2 rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-xs dark:border-zinc-800 dark:bg-[var(--aftloz-bg)]">
                            {editReq.edit_field !== 'crew_logo' ? (
                              <p className="text-zinc-800 dark:text-zinc-200">
                                <span className="font-bold text-zinc-500 dark:text-zinc-400">
                                  Proposed change:{' '}
                                </span>
                                {editReq.edit_field === 'crew_type'
                                  ? formatCrewTypeLabel(editReq.proposed_value as CrewType)
                                  : editReq.proposed_value}
                              </p>
                            ) : (
                              <p className="text-zinc-800 dark:text-zinc-200">
                                <span className="font-bold text-zinc-500 dark:text-zinc-400">
                                  Proposed change:{' '}
                                </span>
                                New logo image attached above
                              </p>
                            )}
                            <p className="text-zinc-700 dark:text-zinc-300">
                              <span className="font-bold text-zinc-500 dark:text-zinc-400">
                                Reason:{' '}
                              </span>
                              {editReq.reason_note}
                            </p>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                ) : null}

                {/* Pending New Crew Applications */}
                {pendingApplications.length > 0 ? (
                  <div className="space-y-3">
                    {pendingEditRequests.length > 0 ? (
                      <p className="text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-[#FFB800]">
                        New Crew Applications ({pendingApplications.length})
                      </p>
                    ) : null}
                    {pendingApplications.map((req) => {
                      const applicant = req.requesterProfile;
                      const logoSrc = isSafeHttpUrl(req.logo_url) ? req.logo_url! : null;
                      const busy = reviewingId === req.id;
                      const loc = req.crew_location?.trim() ?? '';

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
                                <div className="flex flex-wrap items-center gap-2">
                                  <h3 className="font-display text-lg font-extrabold text-zinc-900 dark:text-white">
                                    {req.crew_name}
                                  </h3>
                                  <span
                                    className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${getCrewTypeBadgeClass(
                                      req.crew_type,
                                    )}`}
                                  >
                                    {formatCrewTypeLabel(req.crew_type)}
                                  </span>
                                  {duplicateCrewNames.has(req.crew_name.trim().toLowerCase()) ? (
                                    <span className="inline-flex items-center gap-1 rounded-md border border-[#FFB800]/60 bg-[#FFB800]/15 px-2 py-0.5 text-[10px] font-extrabold text-amber-800 dark:text-[#FFB800]">
                                      <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                                      <span>Duplicate Name</span>
                                    </span>
                                  ) : null}
                                </div>
                                <p className="mt-0.5 flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                                  {loc ? (
                                    <>
                                      <MapPin className="h-3.5 w-3.5 text-[#00F0FF]" />
                                      <span>{loc}</span>
                                      <span>·</span>
                                    </>
                                  ) : null}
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
                        </article>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            )
          ) : (
            /* Accepted OR Rejected Management Section */
            <div className="space-y-3">
              {activeManageList.length === 0 && reviewedEditRequests.length === 0 ? (
                <div
                  className={`rounded-2xl border bg-white p-8 text-center dark:bg-[var(--aftloz-surface)] ${
                    ownerTab === 'approved'
                      ? 'border-emerald-500/35'
                      : 'border-[#FF4D5A]/35'
                  }`}
                >
                  <p className="font-display text-base font-bold text-zinc-900 dark:text-white">
                    {ownerTab === 'approved'
                      ? 'No accepted crews'
                      : 'No rejected crew applications'}
                  </p>
                </div>
              ) : (
                <>
                  {activeManageList.length > 0 ? (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-zinc-200 bg-white px-4 py-3 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]">
                        <button
                          type="button"
                          onClick={toggleSelectAllInActiveTab}
                          className="inline-flex min-h-[38px] items-center gap-2 rounded-xl px-2.5 text-xs font-bold text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800"
                        >
                          {selectedInActiveTab.length === activeManageList.length ? (
                            <CheckSquare className="h-4 w-4 text-[#00F0FF]" />
                          ) : (
                            <Square className="h-4 w-4 text-zinc-400" />
                          )}
                          <span>
                            {selectedInActiveTab.length === activeManageList.length
                              ? 'Deselect All'
                              : 'Select All'}
                          </span>
                        </button>

                        <div className="flex flex-wrap items-center gap-2">
                          {selectedInActiveTab.length > 0 ? (
                            <button
                              type="button"
                              disabled={deletingIds}
                              onClick={() =>
                                void handleDeleteIds(
                                  selectedInActiveTab,
                                  `${selectedInActiveTab.length} selected ${
                                    ownerTab === 'approved' ? 'accepted' : 'rejected'
                                  } crew(s) removed`,
                                )
                              }
                              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#FF4D5A] px-3.5 text-xs font-extrabold text-white hover:brightness-110 disabled:opacity-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Delete Selected ({selectedInActiveTab.length})</span>
                            </button>
                          ) : null}

                          <button
                            type="button"
                            disabled={deletingIds}
                            onClick={() =>
                              setConfirmDeleteAllTab(
                                ownerTab === 'approved' ? 'approved' : 'rejected',
                              )
                            }
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#FF4D5A]/50 bg-[#FF4D5A]/10 px-3.5 text-xs font-bold text-[#FF4D5A] hover:bg-[#FF4D5A]/20 disabled:opacity-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Delete All</span>
                          </button>
                        </div>
                      </div>

                      {confirmDeleteAllTab === ownerTab ? (
                        <div
                          role="alertdialog"
                          aria-label="Confirm delete all"
                          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#FF4D5A]/60 bg-[#FF4D5A]/12 px-4 py-3"
                        >
                          <p className="text-xs font-bold text-rose-900 dark:text-rose-200">
                            Delete all {activeManageList.length}{' '}
                            {ownerTab === 'approved'
                              ? 'accepted crews'
                              : 'rejected applications'}
                            ?
                            {ownerTab === 'approved'
                              ? ' This also removes them from Community Crews.'
                              : ''}
                          </p>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={deletingIds}
                              onClick={() => setConfirmDeleteAllTab(null)}
                              className="min-h-[36px] rounded-xl border border-zinc-300 bg-white px-3 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={deletingIds}
                              onClick={() =>
                                void handleDeleteIds(
                                  activeManageList.map((item) => item.id),
                                  `All ${activeManageList.length} ${
                                    ownerTab === 'approved' ? 'accepted' : 'rejected'
                                  } entries deleted`,
                                )
                              }
                              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#FF4D5A] px-3.5 text-xs font-extrabold text-white hover:brightness-110 disabled:opacity-50"
                            >
                              {deletingIds ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Trash2 className="h-3.5 w-3.5" />
                              )}
                              <span>Confirm Delete All</span>
                            </button>
                          </div>
                        </div>
                      ) : null}

                      <div className="space-y-3">
                        {activeManageList.map((req) => {
                          const isChecked = selectedIds.has(req.id);
                          const logoSrc = isSafeHttpUrl(req.logo_url) ? req.logo_url! : null;
                          const isApproved = req.status === 'approved';
                          const loc = req.crew_location?.trim() ?? '';

                          return (
                            <article
                              key={req.id}
                              className={`rounded-2xl border bg-white p-4 dark:bg-[var(--aftloz-surface)] ${
                                isApproved
                                  ? 'border-emerald-500/45'
                                  : 'border-[#FF4D5A]/45'
                              }`}
                            >
                              <div className="flex flex-wrap items-start justify-between gap-3">
                                <div className="flex items-start gap-3">
                                  <button
                                    type="button"
                                    onClick={() => toggleSelectId(req.id)}
                                    aria-label={`Select ${req.crew_name}`}
                                    aria-pressed={isChecked}
                                    className="mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-zinc-600 hover:text-[#00F0FF] dark:text-zinc-300"
                                  >
                                    {isChecked ? (
                                      <CheckSquare className="h-5 w-5 text-[#00F0FF]" />
                                    ) : (
                                      <Square className="h-5 w-5 text-zinc-400" />
                                    )}
                                  </button>

                                  {logoSrc ? (
                                    <img
                                      src={logoSrc}
                                      alt={`${req.crew_name} logo`}
                                      className="h-12 w-12 shrink-0 rounded-xl border border-zinc-200 object-cover dark:border-zinc-700"
                                    />
                                  ) : null}

                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <h3 className="font-display text-base font-extrabold text-zinc-900 dark:text-white">
                                        {req.crew_name}
                                      </h3>
                                      <span
                                        className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${getCrewTypeBadgeClass(
                                          req.crew_type,
                                        )}`}
                                      >
                                        {formatCrewTypeLabel(req.crew_type)}
                                      </span>
                                      <span
                                        className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                                          isApproved
                                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                            : 'bg-[#FF4D5A]/15 text-[#FF4D5A]'
                                        }`}
                                      >
                                        {isApproved ? 'Accepted' : 'Rejected'}
                                      </span>
                                      {isApproved &&
                                      duplicateCrewNames.has(req.crew_name.trim().toLowerCase()) ? (
                                        <span className="inline-flex items-center gap-1 rounded-md border border-[#FFB800]/60 bg-[#FFB800]/15 px-2 py-0.5 text-[10px] font-extrabold text-amber-800 dark:text-[#FFB800]">
                                          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                                          <span>Duplicate Name</span>
                                        </span>
                                      ) : null}
                                    </div>
                                    <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                                      {loc ? `${loc} · ` : ''}@
                                      {req.requesterProfile?.username ?? 'member'} ·{' '}
                                      {formatRelativeTime(req.created_at)}
                                    </p>
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  disabled={deletingIds}
                                  onClick={() =>
                                    void handleDeleteIds(
                                      [req.id],
                                      `Deleted "${req.crew_name}"`,
                                    )
                                  }
                                  aria-label={`Delete ${req.crew_name}`}
                                  className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-zinc-200 px-3 text-xs font-semibold text-zinc-600 hover:border-[#FF4D5A]/50 hover:bg-[#FF4D5A]/10 hover:text-[#FF4D5A] disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-300"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  <span>Delete</span>
                                </button>
                              </div>

                              {req.description ? (
                                <p className="mt-2.5 pl-9 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                                  {req.description}
                                </p>
                              ) : null}
                            </article>
                          );
                        })}
                      </div>
                    </>
                  ) : null}

                  {reviewedEditRequests.length > 0 ? (
                    <div className="space-y-2.5 pt-2">
                      <p className="text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                        Reviewed Edit Requests ({reviewedEditRequests.length})
                      </p>
                      {reviewedEditRequests.map((editReq) => (
                        <article
                          key={editReq.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-white p-4 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded-md border border-[#00F0FF]/45 bg-[#00F0FF]/10 px-2 py-0.5 text-[10px] font-bold text-cyan-800 dark:text-[#00F0FF]">
                                Edit Request
                              </span>
                              <span className="font-display text-sm font-extrabold text-zinc-900 dark:text-white">
                                {editReq.crew_name}
                              </span>
                              <span className="text-xs text-zinc-500 dark:text-zinc-400">
                                ({formatCrewEditFieldLabel(editReq.edit_field)})
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-300">
                              {editReq.reason_note}
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={() => void handleDeleteEditRequest(editReq.id)}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-zinc-200 px-2.5 text-xs font-semibold text-zinc-600 hover:border-[#FF4D5A]/50 hover:text-[#FF4D5A] dark:border-zinc-700 dark:text-zinc-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Remove</span>
                          </button>
                        </article>
                      ))}
                    </div>
                  ) : null}
                </>
              )}
            </div>
          )}
        </div>
      ) : null}

      {/* Request Edit Modal */}
      {editingCrew && userId && provider ? (
        <CrewEditRequestModal
          crew={editingCrew}
          userId={userId}
          provider={provider}
          onClose={() => setEditingCrew(null)}
          onSubmitted={(created) => {
            setEditRequests((prev) => [created, ...prev]);
          }}
        />
      ) : null}

      {/* Floating Upload Progress Overlay for Crew Logo */}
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
                    {uploadStage || 'Uploading crew logo...'}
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
