import {
  AlertTriangle,
  Ban,
  Clock,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {useEffect, useState, type FormEvent} from 'react';
import {useToast} from '../../context/ToastContext';
import {getDisplayName} from '../../lib/profileDisplay';
import {banUserSchema} from '../../lib/validation';
import {authService, isProfileSuspended} from '../../services/authService';
import type {
  AuthProviderType,
  BanDurationOption,
  MemberProfile,
  Profile,
  ProfileSummary,
} from '../../types/database';
import {ProviderBadge} from '../layout/ProviderBadge';
import {UserAvatar} from '../layout/UserAvatar';

export type ModerationTarget =
  | Profile
  | MemberProfile
  | (ProfileSummary & Partial<MemberProfile>);

interface ModerationModalProps {
  isOpen: boolean;
  target: ModerationTarget | null;
  onClose: () => void;
  onModerated: (result: {
    action: 'ban' | 'unban' | 'delete';
    targetUserId: string;
    targetProvider: AuthProviderType;
  }) => void;
}

const DURATION_OPTIONS: Array<{value: BanDurationOption; label: string}> = [
  {value: '1h', label: '1 Hour'},
  {value: '24h', label: '24 Hours'},
  {value: '7d', label: '7 Days'},
  {value: '30d', label: '30 Days'},
  {value: 'permanent', label: 'Permanent'},
];

export function ModerationModal({
  isOpen,
  target,
  onClose,
  onModerated,
}: ModerationModalProps) {
  const {showError, showSuccess} = useToast();
  const [duration, setDuration] = useState<BanDurationOption>('24h');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setDuration('24h');
    setReason(target?.ban_reason ?? '');
    setConfirmDelete(false);
  }, [isOpen, target]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, busy, onClose]);

  if (!isOpen || !target) return null;

  const targetProvider = (target.provider ?? 'google') as AuthProviderType;
  const suspension = isProfileSuspended(target);

  const handleBanSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const parsed = banUserSchema.safeParse({duration, reason});
    if (!parsed.success) {
      showError(
        'Reason required',
        parsed.error.issues[0]?.message ?? 'Enter a valid reason.',
      );
      return;
    }

    setBusy(true);
    try {
      await authService.banUser({
        targetUserId: target.id,
        targetProvider,
        duration: parsed.data.duration,
        reason: parsed.data.reason,
      });
      showSuccess(
        parsed.data.duration === 'permanent' ? 'User banned' : 'Timeout applied',
        `@${target.username ?? 'member'}`,
      );
      onModerated({
        action: 'ban',
        targetUserId: target.id,
        targetProvider,
      });
      onClose();
    } catch (err) {
      showError('Moderation failed', err);
    } finally {
      setBusy(false);
    }
  };

  const handleUnban = async () => {
    setBusy(true);
    try {
      await authService.unbanUser({
        targetUserId: target.id,
        targetProvider,
      });
      showSuccess('Ban lifted', `@${target.username ?? 'member'}`);
      onModerated({
        action: 'unban',
        targetUserId: target.id,
        targetProvider,
      });
      onClose();
    } catch (err) {
      showError('Could not unban user', err);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteUser = async () => {
    setBusy(true);
    try {
      await authService.deleteUserAccountByOwner({
        targetUserId: target.id,
        targetProvider,
      });
      showSuccess('User deleted', `@${target.username ?? 'member'}`);
      onModerated({
        action: 'delete',
        targetUserId: target.id,
        targetProvider,
      });
      onClose();
    } catch (err) {
      showError('Could not delete user', err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mod-modal-title"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div
        className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl border border-zinc-200 bg-white p-5 shadow-2xl sm:max-w-md sm:rounded-2xl sm:p-6 dark:border-[#1f2432] dark:bg-[#11141c]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <UserAvatar
              username={target.username}
              avatarUrl={target.avatar_url}
              size="md"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2
                  id="mod-modal-title"
                  className="truncate font-display text-base font-extrabold text-zinc-900 dark:text-white"
                >
                  Moderate {getDisplayName(target)}
                </h2>
                <ProviderBadge provider={targetProvider} compact />
              </div>
              {target.username ? (
                <p className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
                  @{target.username}
                </p>
              ) : null}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close moderation modal"
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {suspension.suspended ? (
          <div className="mt-4 rounded-xl border border-[#FF4D5A]/45 bg-[#FF4D5A]/10 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#FF4D5A]">
                <Clock className="h-3.5 w-3.5" />
                <span>
                  {suspension.permanent
                    ? 'Permanently Banned'
                    : `Timed Out until ${new Date(suspension.until!).toLocaleString()}`}
                </span>
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleUnban()}
                className="flex min-h-[34px] items-center gap-1 rounded-lg bg-emerald-500 px-3 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Unban</span>
              </button>
            </div>
            {suspension.reason ? (
              <p className="mt-1.5 text-xs text-zinc-700 dark:text-zinc-200">
                Reason: {suspension.reason}
              </p>
            ) : null}
          </div>
        ) : null}

        <form onSubmit={handleBanSubmit} className="mt-5 space-y-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Timeout / Ban Duration
            </p>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {DURATION_OPTIONS.map((opt) => {
                const active = duration === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setDuration(opt.value)}
                    className={`min-h-[40px] rounded-xl border px-3 text-xs font-bold transition-all ${
                      active
                        ? opt.value === 'permanent'
                          ? 'border-[#FF4D5A] bg-[#FF4D5A]/15 text-[#FF4D5A]'
                          : 'border-[#00F0FF] bg-[#00F0FF]/15 text-cyan-700 dark:text-[#00F0FF]'
                        : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-[#090a0f] dark:text-zinc-300 dark:hover:bg-zinc-800'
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
              htmlFor="mod-ban-reason"
              className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
            >
              Reason <span className="text-[#FF4D5A]">*</span>
            </label>
            <textarea
              id="mod-ban-reason"
              rows={3}
              maxLength={400}
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain why this action is being taken..."
              className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#00F0FF] focus:outline-none dark:border-zinc-800 dark:bg-[#090a0f] dark:text-zinc-100"
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#FFB800] px-4 text-xs font-extrabold text-[#05080d] hover:brightness-110 disabled:opacity-50"
          >
            <Ban className="h-4 w-4" />
            <span>
              {busy
                ? 'Applying...'
                : duration === 'permanent'
                  ? 'Ban Permanently'
                  : 'Apply Timeout'}
            </span>
          </button>
        </form>

        <div className="mt-5 border-t border-zinc-200 pt-4 dark:border-zinc-800">
          {!confirmDelete ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmDelete(true)}
              className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-[#FF4D5A]/45 bg-[#FF4D5A]/10 px-4 text-xs font-bold text-[#FF4D5A] hover:bg-[#FF4D5A]/20 disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" />
              <span>Delete Account</span>
            </button>
          ) : (
            <div className="space-y-2.5 rounded-xl border border-[#FF4D5A]/50 bg-[#FF4D5A]/10 p-3.5">
              <div className="flex items-start gap-2 text-xs text-rose-700 dark:text-rose-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#FF4D5A]" />
                <span>
                  This permanently deletes @{target.username ?? 'member'} and all of their posts, comments, and trades.
                </span>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmDelete(false)}
                  className="min-h-[38px] flex-1 rounded-xl border border-zinc-300 bg-white px-3 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-[#090a0f] dark:text-zinc-200"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDeleteUser()}
                  className="min-h-[38px] flex-1 rounded-xl bg-[#FF4D5A] px-3 text-xs font-extrabold text-white hover:brightness-110 disabled:opacity-50"
                >
                  {busy ? 'Deleting...' : 'Confirm Delete'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
