import {
  AlertTriangle,
  Ban,
  Clock,
  ShieldCheck,
  Trash2,
  UserX,
  VolumeX,
  X,
} from 'lucide-react';
import {useEffect, useState, type FormEvent} from 'react';
import {useToast} from '../../context/ToastContext';
import {getDisplayName} from '../../lib/profileDisplay';
import {moderationActionSchema} from '../../lib/validation';
import {
  authService,
  isProfileSuspended,
  isProfileTimedOut,
} from '../../services/authService';
import type {
  AuthProviderType,
  KickDurationOption,
  MemberProfile,
  Profile,
  ProfileSummary,
  TempBanDurationOption,
  TimeoutDurationOption,
} from '../../types/database';
import {UserAvatar} from '../layout/UserAvatar';

export type ModerationTarget =
  | Profile
  | MemberProfile
  | (ProfileSummary & Partial<MemberProfile>);

type ModerationMode = 'timeout' | 'temp_ban' | 'kick';
type AnyModDuration =
  | TimeoutDurationOption
  | TempBanDurationOption
  | KickDurationOption;

interface ModerationModalProps {
  isOpen: boolean;
  target: ModerationTarget | null;
  onClose: () => void;
  onModerated: (result: {
    action: 'timeout' | 'ban' | 'unban' | 'delete';
    targetUserId: string;
    targetProvider: AuthProviderType;
  }) => void;
}

const TIMEOUT_OPTIONS: Array<{value: TimeoutDurationOption; label: string}> = [
  {value: '10m', label: '10 Mins'},
  {value: '1h', label: '1 Hour'},
  {value: '24h', label: '24 Hours'},
  {value: '7d', label: '7 Days'},
];

const TEMP_BAN_OPTIONS: Array<{value: TempBanDurationOption; label: string}> = [
  {value: '1h', label: '1 Hour'},
  {value: '24h', label: '24 Hours'},
  {value: '7d', label: '7 Days'},
  {value: '30d', label: '30 Days'},
];

const KICK_OPTIONS: Array<{value: KickDurationOption; label: string}> = [
  {value: '5m', label: '5 Mins'},
  {value: '15m', label: '15 Mins'},
];

const MODE_LABELS: Record<ModerationMode, string> = {
  timeout: 'Timeout (Mute)',
  temp_ban: 'Temp Ban',
  kick: 'Kick',
};

export function ModerationModal({
  isOpen,
  target,
  onClose,
  onModerated,
}: ModerationModalProps) {
  const {showError, showSuccess} = useToast();
  const [mode, setMode] = useState<ModerationMode>('timeout');
  const [duration, setDuration] = useState<AnyModDuration>('1h');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setMode('timeout');
    setDuration('1h');
    setReason(target?.timeout_reason ?? target?.ban_reason ?? '');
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
  const timeoutInfo = isProfileTimedOut(target);

  const durationChoices =
    mode === 'timeout'
      ? TIMEOUT_OPTIONS
      : mode === 'temp_ban'
        ? TEMP_BAN_OPTIONS
        : KICK_OPTIONS;

  const handleModeSwitch = (nextMode: ModerationMode) => {
    setMode(nextMode);
    if (nextMode === 'timeout') setDuration('1h');
    else if (nextMode === 'temp_ban') setDuration('24h');
    else setDuration('5m');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const parsed = moderationActionSchema.safeParse({mode, duration, reason});
    if (!parsed.success) {
      showError(
        'Check moderation inputs',
        parsed.error.issues[0]?.message ?? 'Invalid moderation option.',
      );
      return;
    }

    setBusy(true);
    try {
      await authService.applyModerationAction({
        targetUserId: target.id,
        targetProvider,
        mode: parsed.data.mode,
        duration: parsed.data.duration,
        reason: parsed.data.reason,
      });
      showSuccess(
        parsed.data.mode === 'timeout'
          ? 'Timeout mute applied'
          : parsed.data.mode === 'kick'
            ? 'Member kicked'
            : 'Temp ban applied',
        `@${target.username ?? 'member'}`,
      );
      onModerated({
        action: parsed.data.mode === 'timeout' ? 'timeout' : 'ban',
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

  const handleClearScope = async (scope: 'timeout' | 'ban') => {
    setBusy(true);
    try {
      await authService.clearModerationAction({
        targetUserId: target.id,
        targetProvider,
        scope,
      });
      showSuccess(
        scope === 'timeout' ? 'Timeout cleared' : 'Ban lifted',
        `@${target.username ?? 'member'}`,
      );
      onModerated({
        action: 'unban',
        targetUserId: target.id,
        targetProvider,
      });
      onClose();
    } catch (err) {
      showError('Could not update moderation status', err);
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
              isOwner={target.is_owner === true}
              size="md"
            />
            <div className="min-w-0">
              <h2
                id="mod-modal-title"
                className="truncate font-display text-base font-extrabold text-zinc-900 dark:text-white"
              >
                Moderate {getDisplayName(target)}
              </h2>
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

        {timeoutInfo.timedOut ? (
          <div className="mt-4 rounded-xl border border-amber-500/45 bg-amber-500/12 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-amber-700 dark:text-amber-300">
                <VolumeX className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Muted until {new Date(timeoutInfo.until!).toLocaleString()}
                </span>
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleClearScope('timeout')}
                className="flex min-h-[32px] items-center gap-1 rounded-lg bg-emerald-500 px-2.5 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Clear Timeout</span>
              </button>
            </div>
            {timeoutInfo.reason ? (
              <p className="mt-1.5 text-xs text-zinc-700 dark:text-zinc-200">
                Note: {timeoutInfo.reason}
              </p>
            ) : null}
          </div>
        ) : null}

        {suspension.suspended ? (
          <div className="mt-3 rounded-xl border border-[#FF4D5A]/45 bg-[#FF4D5A]/10 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#FF4D5A]">
                <Clock className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Temp Banned until {new Date(suspension.until!).toLocaleString()}
                </span>
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleClearScope('ban')}
                className="flex min-h-[32px] items-center gap-1 rounded-lg bg-emerald-500 px-2.5 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Unban</span>
              </button>
            </div>
            {suspension.reason ? (
              <p className="mt-1.5 text-xs text-zinc-700 dark:text-zinc-200">
                Note: {suspension.reason}
              </p>
            ) : null}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-zinc-200 bg-zinc-100 p-1 dark:border-zinc-800 dark:bg-[#090a0f]">
            {(['timeout', 'temp_ban', 'kick'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => handleModeSwitch(m)}
                className={`min-h-[38px] rounded-lg px-2 text-xs font-bold transition-all ${
                  mode === m
                    ? m === 'timeout'
                      ? 'bg-amber-500 text-[#090a0f]'
                      : m === 'kick'
                        ? 'bg-white text-zinc-900 shadow-sm dark:bg-[#1a1f2d] dark:text-[#00F0FF]'
                        : 'bg-[#FF4D5A] text-white'
                    : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                }`}
              >
                {MODE_LABELS[m]}
              </button>
            ))}
          </div>

          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              {mode === 'timeout'
                ? 'Mute Duration (Read-Only)'
                : mode === 'kick'
                  ? 'Kick Cooldown'
                  : 'Temp Ban Duration'}
            </p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {durationChoices.map((opt) => {
                const active = duration === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setDuration(opt.value)}
                    className={`min-h-[40px] rounded-xl border px-3 text-xs font-bold transition-all ${
                      active
                        ? 'border-[var(--aftloz-accent)] bg-[var(--aftloz-accent)]/15 text-zinc-900 dark:text-[var(--aftloz-accent)]'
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
              Reason / Note{' '}
              <span className="font-normal text-zinc-400">(optional)</span>
            </label>
            <textarea
              id="mod-ban-reason"
              rows={2}
              maxLength={400}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Optional note shown to member..."
              className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[var(--aftloz-accent)] focus:outline-none dark:border-zinc-800 dark:bg-[#090a0f] dark:text-zinc-100"
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="aftloz-accent-bg flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 text-xs font-extrabold hover:brightness-110 disabled:opacity-50"
          >
            {mode === 'timeout' ? (
              <VolumeX className="h-4 w-4" />
            ) : mode === 'kick' ? (
              <UserX className="h-4 w-4" />
            ) : (
              <Ban className="h-4 w-4" />
            )}
            <span>
              {busy
                ? 'Applying...'
                : mode === 'timeout'
                  ? 'Apply Timeout Mute'
                  : mode === 'kick'
                    ? 'Kick Member'
                    : 'Apply Temp Ban'}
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
                  This removes @{target.username ?? 'member'} and all of their posts,
                  comments, and trades.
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
