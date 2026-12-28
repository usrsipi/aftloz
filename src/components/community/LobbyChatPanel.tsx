import {Crown, Loader2, MessageSquare, MoreVertical, RotateCcw, Send, Trash2, X} from 'lucide-react';
import {useCallback, useEffect, useRef, useState, type FormEvent} from 'react';
import {useToast} from '../../context/ToastContext';
import {formatRelativeTime} from '../../lib/formatters';
import {getDisplayName} from '../../lib/profileDisplay';
import {
  communityService,
  getDailyChatDayKey,
  getDailyChatResetCountdown,
} from '../../services/communityService';
import {klipyAnalytics} from '../../services/klipyService';
import type {AuthProviderType, Profile, ShoutboxMessage} from '../../types/database';
import {CrewInlineBadge} from '../crew/CrewInlineBadge';
import {KlipyPicker, type SelectedKlipyMedia} from '../interactions/KlipyPicker';
import {RichMediaAttachment} from '../interactions/RichMediaAttachment';
import {UserAvatar} from '../layout/UserAvatar';

interface LobbyChatPanelProps {
  isSignedIn: boolean;
  userId: string | null;
  provider: AuthProviderType | null;
  profile: Profile | null;
  isTimedOut?: boolean;
  variant?: 'card' | 'sidebar';
  onOpenSignIn: (reason?: string) => void;
  onNavigateToProfile: (username: string) => void;
}

export function LobbyChatPanel({
  isSignedIn,
  userId,
  provider,
  profile,
  isTimedOut = false,
  variant = 'card',
  onOpenSignIn,
  onNavigateToProfile,
}: LobbyChatPanelProps) {
  const {showError, showSuccess} = useToast();
  const [messages, setMessages] = useState<ShoutboxMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [ownerMenuOpen, setOwnerMenuOpen] = useState(false);
  const ownerMenuRef = useRef<HTMLDivElement | null>(null);
  const [resetting, setResetting] = useState(false);
  const [showKlipyPicker, setShowKlipyPicker] = useState(false);
  const [attachedMedia, setAttachedMedia] = useState<SelectedKlipyMedia | null>(null);
  const [dayKey, setDayKey] = useState(() => getDailyChatDayKey());
  const [resetLabel, setResetLabel] = useState(
    () => getDailyChatResetCountdown().label,
  );

  const loadMessages = useCallback(async () => {
    try {
      const list = await communityService.fetchShoutboxMessages(50);
      setMessages(list);
    } catch {
      // Non-fatal
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMessages();
    const unsub = communityService.subscribeToShoutboxRealtime(() => {
      void loadMessages();
    });
    return unsub;
  }, [loadMessages, dayKey]);

  useEffect(() => {
    if (!ownerMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!ownerMenuRef.current?.contains(e.target as Node)) {
        setOwnerMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOwnerMenuOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [ownerMenuOpen]);

  // Automatic 24-hour daily reset ticker & midnight rollover handler
  useEffect(() => {
    const updateCycle = () => {
      const now = new Date();
      const nextDayKey = getDailyChatDayKey(now);
      setResetLabel(getDailyChatResetCountdown(now).label);
      if (nextDayKey !== dayKey) {
        setDayKey(nextDayKey);
        setMessages([]);
        void communityService.purgeStaleShoutboxMessages(true).then(() => {
          void loadMessages();
        });
      }
    };

    const interval = window.setInterval(updateCycle, 30_000);
    const msToReset = Math.max(1000, getDailyChatResetCountdown().msRemaining + 100);
    const midnightTimer = window.setTimeout(updateCycle, msToReset);

    return () => {
      window.clearInterval(interval);
      window.clearTimeout(midnightTimer);
    };
  }, [dayKey, loadMessages]);

  const sendLobbyPayload = useCallback(
    async (rawBody: string, mediaPayload: SelectedKlipyMedia | null) => {
      if (!isSignedIn || !userId || !provider) {
        onOpenSignIn('Sign in with Discord or Google to chat in the lobby.');
        return;
      }
      if (isTimedOut) {
        showError('Timed out', 'You are currently muted.');
        return;
      }
      const clean = rawBody.trim();
      if ((!clean && !mediaPayload) || sending) return;

      setSending(true);
      setShowKlipyPicker(false);
      setInput('');
      setAttachedMedia(null);
      try {
        await communityService.sendShoutboxMessage({
          userId,
          provider,
          body: clean,
          mediaUrl: mediaPayload?.url ?? null,
          mediaType: mediaPayload?.type ?? null,
        });
        klipyAnalytics.trackEngagement('lobby_chat', {
          hasMedia: Boolean(mediaPayload?.url),
        });
        const fresh = await communityService.fetchShoutboxMessages(50);
        setMessages(fresh);
      } catch (err) {
        setInput(clean);
        setAttachedMedia(mediaPayload);
        showError('Could not send message', err);
      } finally {
        setSending(false);
      }
    },
    [isSignedIn, userId, provider, isTimedOut, sending, onOpenSignIn, showError],
  );

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    await sendLobbyPayload(input, attachedMedia);
  };

  const handleDelete = async (messageId: string) => {
    setMessages((prev) => prev.filter((m) => m.id !== messageId));
    try {
      await communityService.deleteShoutboxMessage(messageId);
    } catch (err) {
      showError('Could not delete message', err);
    }
  };

  const handleResetLobby = async () => {
    if (profile?.is_owner !== true || resetting) return;
    setResetting(true);
    try {
      await communityService.resetLobbyChat();
      setMessages([]);
      setConfirmReset(false);
      showSuccess('Lobby cleared', 'Fresh lobby chat is live.');
    } catch (err) {
      showError('Could not reset lobby', err);
    } finally {
      setResetting(false);
    }
  };

  const isSidebar = variant === 'sidebar';
  const isOwner = profile?.is_owner === true;

  return (
    <div
      className={
        isSidebar
          ? 'flex h-full min-h-0 flex-col'
          : 'flex h-full flex-col rounded-2xl border border-zinc-200/75 bg-white p-5 dark:border-white/[0.06] dark:bg-[var(--aftloz-surface)]'
      }
    >
      <div
        className={
          isSidebar
            ? 'flex shrink-0 items-center justify-between gap-2 border-b border-zinc-200/70 px-3.5 py-2.5 dark:border-white/[0.06]'
            : 'flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200/70 pb-3 dark:border-white/[0.06]'
        }
      >
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-zinc-400" aria-hidden="true" />
          <h2 className="font-display text-sm font-bold text-zinc-900 dark:text-white">
            Lobby Chat
          </h2>
        </div>

        <div className="flex items-center gap-2.5">
          <span
            title="Lobby chat clears automatically every 24 hours at 00:00 UTC"
            className="font-mono text-[11px] tabular-nums text-zinc-500 dark:text-[#a1a1aa]"
          >
            {isSidebar ? resetLabel : `Resets ${resetLabel}`}
          </span>

          {isOwner ? (
            confirmReset ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={resetting}
                  onClick={() => void handleResetLobby()}
                  className="inline-flex min-h-[26px] items-center gap-1 rounded-md bg-[#B84A3E] px-2 text-[11px] font-semibold text-white hover:brightness-110 disabled:opacity-50"
                >
                  {resetting ? <Loader2 className="h-2.5 w-2.5 animate-spin" /> : null}
                  <span>Clear</span>
                </button>
                <button
                  type="button"
                  disabled={resetting}
                  onClick={() => setConfirmReset(false)}
                  className="min-h-[26px] px-1.5 text-[11px] font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <div ref={ownerMenuRef} className="relative">
                <button
                  type="button"
                  aria-label="Lobby options"
                  aria-expanded={ownerMenuOpen}
                  onClick={() => setOwnerMenuOpen((prev) => !prev)}
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/[0.08] dark:hover:text-white"
                >
                  <MoreVertical className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                {ownerMenuOpen ? (
                  <div className="absolute right-0 top-full z-40 mt-1 w-40 overflow-hidden rounded-xl border border-zinc-200/80 bg-white p-1 shadow-xl dark:border-white/[0.1] dark:bg-[#171B24]">
                    <button
                      type="button"
                      onClick={() => {
                        setOwnerMenuOpen(false);
                        setConfirmReset(true);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[#E07264] transition-colors hover:bg-[#E07264]/12"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Reset Lobby</span>
                    </button>
                  </div>
                ) : null}
              </div>
            )
          ) : null}
        </div>
      </div>

      <div
        className={
          isSidebar
            ? 'min-h-0 flex-1 space-y-1.5 overflow-y-auto px-3 py-3'
            : 'mt-3 max-h-72 min-h-[190px] flex-1 space-y-1.5 overflow-y-auto pr-1'
        }
      >
        {loading ? (
          <div className="space-y-2 py-2">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-10 animate-pulse rounded-xl bg-zinc-100 dark:bg-white/[0.04]"
              />
            ))}
          </div>
        ) : messages.length === 0 ? (
          <p className="py-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
            Daily lobby is fresh — say what&apos;s good!
          </p>
        ) : (
          messages.map((msg) => {
            const canDelete =
              profile?.is_owner === true ||
              (userId && provider && msg.user_id === userId && msg.provider === provider);
            const senderHandle = msg.profile?.username;

            return (
              <div
                key={msg.id}
                className="aftloz-chat-enter group flex items-start gap-2 rounded-xl px-2 py-1.5 transition-colors hover:bg-zinc-100/80 dark:hover:bg-white/[0.04]"
              >
                <UserAvatar
                  username={msg.profile?.username}
                  avatarUrl={msg.profile?.avatar_url}
                  size="xs"
                  isOwner={msg.profile?.is_owner === true}
                  className="mt-0.5 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => senderHandle && onNavigateToProfile(senderHandle)}
                      className={`min-w-0 truncate text-[11px] font-bold hover:underline ${
                        msg.profile?.is_owner
                          ? 'aftloz-owner-rainbow font-extrabold'
                          : 'text-zinc-900 dark:text-white'
                      }`}
                    >
                      {getDisplayName(msg.profile, msg.profile?.username || 'Member')}
                    </button>
                    {msg.profile?.is_owner ? (
                      <span className="aftloz-owner-badge-rainbow inline-flex shrink-0 items-center gap-0.5 rounded border px-1 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-[#DFCFAF]">
                        <Crown className="h-2.5 w-2.5 text-[#DFCFAF]" aria-hidden="true" />
                        <span>Owner</span>
                      </span>
                    ) : null}
                    <span className="shrink-0">
                      <CrewInlineBadge crew={msg.profile?.crew} />
                    </span>
                    <span className="shrink-0 whitespace-nowrap font-mono text-[10px] tabular-nums text-zinc-500 dark:text-[#a1a1aa]">
                      {formatRelativeTime(msg.created_at)}
                    </span>
                  </div>
                  {msg.body ? (
                    <p className="break-words text-xs leading-snug text-zinc-700 dark:text-zinc-300">
                      {msg.body}
                    </p>
                  ) : null}
                  <RichMediaAttachment
                    mediaUrl={msg.media_url}
                    mediaType={msg.media_type}
                    compact
                  />
                </div>
                {canDelete ? (
                  <button
                    type="button"
                    onClick={() => void handleDelete(msg.id)}
                    aria-label="Delete message"
                    className="opacity-0 transition-opacity group-hover:opacity-100 text-zinc-400 hover:text-[#B87A70]"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            );
          })
        )}
      </div>

      <form
        onSubmit={handleSend}
        className={
          isSidebar
            ? 'shrink-0 space-y-2 border-t border-zinc-200/80 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] dark:border-white/[0.07]'
            : 'mt-3 space-y-2 border-t border-zinc-200/70 pt-3 dark:border-white/[0.07]'
        }
      >
        {attachedMedia ? (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200/80 bg-zinc-50 px-2.5 py-1.5 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)]">
            <div className="flex min-w-0 items-center gap-2">
              <img
                src={attachedMedia.url}
                alt={attachedMedia.title}
                width={32}
                height={32}
                decoding="async"
                referrerPolicy="no-referrer"
                className="h-8 w-8 shrink-0 rounded-lg object-cover"
              />
              <span className="truncate text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">
                {attachedMedia.title}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setAttachedMedia(null)}
              aria-label="Remove attachment"
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-zinc-400 hover:text-zinc-900 dark:hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : null}

        <div className="flex items-center gap-2">
          <KlipyPicker
            isOpen={showKlipyPicker}
            customerId={userId}
            align={isSidebar ? 'right' : 'left'}
            compactButton
            onToggle={() => setShowKlipyPicker((prev) => !prev)}
            onClose={() => setShowKlipyPicker(false)}
            onSelectMedia={(media) => {
              void sendLobbyPayload(input, media);
            }}
          />
          <label
            htmlFor={isSidebar ? 'lobby-message-sidebar' : 'lobby-message'}
            className="sr-only"
          >
            Lobby message
          </label>
          <input
            id={isSidebar ? 'lobby-message-sidebar' : 'lobby-message'}
            name="message"
            type="text"
            maxLength={240}
            value={input}
            disabled={isTimedOut || sending}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              isTimedOut
                ? 'You are timed out'
                : isSignedIn
                  ? 'Message lobby...'
                  : 'Sign in to chat'
            }
            className="min-h-[38px] min-w-0 flex-1 rounded-xl border border-zinc-200/80 bg-zinc-50 px-3 text-xs text-zinc-900 placeholder:text-zinc-500 focus:border-[var(--aftloz-accent)] focus:outline-none disabled:opacity-50 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-100 dark:placeholder:text-[#a1a1aa]"
          />
          <button
            type="submit"
            disabled={isTimedOut || sending || (!input.trim() && !attachedMedia)}
            aria-label="Send lobby message"
            className="aftloz-accent-bg flex min-h-[38px] min-w-[38px] shrink-0 items-center justify-center rounded-xl disabled:opacity-45"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </form>
    </div>
  );
}
