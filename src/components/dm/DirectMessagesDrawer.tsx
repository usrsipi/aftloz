import {
  ArrowLeft,
  Loader2,
  MessageCircle,
  Send,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import {useToast} from '../../context/ToastContext';
import {formatRelativeTime} from '../../lib/formatters';
import {dmMessageSchema} from '../../lib/validation';
import {dmService} from '../../services/dmService';
import type {
  AuthProviderType,
  ConversationThread,
  DirectMessageRecord,
  ProfileSummary,
} from '../../types/database';
import {UserAvatar} from '../layout/UserAvatar';

interface DirectMessagesDrawerProps {
  isOpen: boolean;
  userId: string;
  provider: AuthProviderType;
  initialPartner: ProfileSummary | null;
  onClose: () => void;
  onUnreadCountChange: (count: number) => void;
  onNavigateToProfile: (username: string) => void;
}

export function DirectMessagesDrawer({
  isOpen,
  userId,
  provider,
  initialPartner,
  onClose,
  onUnreadCountChange,
  onNavigateToProfile,
}: DirectMessagesDrawerProps) {
  const {showError} = useToast();

  const [threads, setThreads] = useState<ConversationThread[]>([]);
  const [loadingThreads, setLoadingThreads] = useState(false);

  const [activePartner, setActivePartner] = useState<ProfileSummary | null>(
    initialPartner,
  );
  const [messages, setMessages] = useState<DirectMessageRecord[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);

  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen && initialPartner) {
      setActivePartner(initialPartner);
    }
  }, [isOpen, initialPartner]);

  const refreshConversations = useCallback(async () => {
    setLoadingThreads(true);
    try {
      const list = await dmService.fetchConversations(userId, provider);
      setThreads(list);
      const totalUnread = list.reduce((acc, t) => acc + t.unreadCount, 0);
      onUnreadCountChange(totalUnread);
    } catch (err) {
      showError('Could not load DMs', err);
    } finally {
      setLoadingThreads(false);
    }
  }, [userId, provider, onUnreadCountChange, showError]);

  const loadThread = useCallback(
    async (partner: ProfileSummary, silent = false) => {
      const partnerProv = (partner.provider ?? 'google') as AuthProviderType;
      if (!silent) setLoadingMessages(true);
      try {
        const list = await dmService.fetchThreadMessages(
          userId,
          provider,
          partner.id,
          partnerProv,
        );
        setMessages(list);
        await dmService.markThreadAsRead(
          userId,
          provider,
          partner.id,
          partnerProv,
        );
        setThreads((prev) => {
          const next = prev.map((t) =>
            t.partnerId === partner.id && t.partnerProvider === partnerProv
              ? {...t, unreadCount: 0}
              : t,
          );
          onUnreadCountChange(
            next.reduce((acc, t) => acc + t.unreadCount, 0),
          );
          return next;
        });
      } catch (err) {
        if (!silent) showError('Could not load chat', err);
      } finally {
        if (!silent) setLoadingMessages(false);
      }
    },
    [userId, provider, onUnreadCountChange, showError],
  );

  useEffect(() => {
    if (!isOpen) return;
    void refreshConversations();
  }, [isOpen, refreshConversations]);

  useEffect(() => {
    if (!isOpen || !activePartner) return;
    void loadThread(activePartner, false);
    window.setTimeout(() => inputRef.current?.focus(), 80);

    const interval = window.setInterval(() => {
      void loadThread(activePartner, true);
    }, 6000);

    return () => window.clearInterval(interval);
  }, [isOpen, activePartner, loadThread]);

  useEffect(() => {
    if (!isOpen) return;
    const unsubscribe = dmService.subscribeToMessages(userId, (msg) => {
      const partnerProv = (activePartner?.provider ?? 'google') as AuthProviderType;
      const belongsToOpenThread =
        activePartner &&
        ((msg.sender_id === activePartner.id &&
          msg.sender_provider === partnerProv &&
          msg.recipient_id === userId &&
          msg.recipient_provider === provider) ||
          (msg.sender_id === userId &&
            msg.sender_provider === provider &&
            msg.recipient_id === activePartner.id &&
            msg.recipient_provider === partnerProv));

      if (belongsToOpenThread) {
        setMessages((prev) =>
          prev.some((m) => m.id === msg.id) ? prev : [...prev, msg],
        );
        if (msg.recipient_id === userId && msg.recipient_provider === provider) {
          void dmService.markThreadAsRead(
            userId,
            provider,
            activePartner.id,
            partnerProv,
          );
        }
      }
      void refreshConversations();
    });

    return unsubscribe;
  }, [isOpen, userId, provider, activePartner, refreshConversations]);

  useEffect(() => {
    if (messages.length > 0) {
      bottomRef.current?.scrollIntoView({behavior: 'smooth'});
    }
  }, [messages.length]);

  if (!isOpen) return null;

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    if (!activePartner) return;

    const parsed = dmMessageSchema.safeParse({body: draft});
    if (!parsed.success) {
      showError('Invalid message', parsed.error.issues[0]?.message ?? 'Check your message.');
      return;
    }

    const partnerProv = (activePartner.provider ?? 'google') as AuthProviderType;
    setSending(true);
    try {
      const created = await dmService.sendMessage(
        userId,
        provider,
        activePartner.id,
        partnerProv,
        parsed.data.body,
      );
      setMessages((prev) =>
        prev.some((m) => m.id === created.id) ? prev : [...prev, created],
      );
      setDraft('');
      void refreshConversations();
    } catch (err) {
      showError('Could not send DM', err);
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Direct Messages"
    >
      <div
        onClick={onClose}
        className="fixed inset-0 bg-black/70 backdrop-blur-sm"
      />

      <aside className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-zinc-200 bg-white shadow-2xl dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]">
        {/* Header */}
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-zinc-200 px-4 dark:border-[#1f2432]">
          {activePartner ? (
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => setActivePartner(null)}
                aria-label="Back to conversations"
                className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
              <UserAvatar
                username={activePartner.username}
                avatarUrl={activePartner.avatar_url}
                size="sm"
              />
              <button
                type="button"
                onClick={() => {
                  if (activePartner.username) {
                    onClose();
                    onNavigateToProfile(activePartner.username);
                  }
                }}
                className="truncate text-left font-display text-sm font-extrabold text-zinc-900 hover:text-cyan-600 dark:text-white dark:hover:text-[#00F0FF]"
              >
                @{activePartner.username ?? 'member'}
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <MessageCircle className="h-4 w-4 text-[#00F0FF]" />
              <h2 className="font-display text-sm font-extrabold text-zinc-900 dark:text-white">
                Direct Messages
              </h2>
            </div>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Direct Messages"
            className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        {activePartner ? (
          <>
            <div className="flex-1 space-y-2.5 overflow-y-auto p-4">
              {loadingMessages ? (
                <div className="flex h-full items-center justify-center">
                  <Loader2 className="h-5 w-5 animate-spin text-[#00F0FF]" />
                </div>
              ) : messages.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center text-center">
                  <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    Start a trade chat with @{activePartner.username ?? 'member'}
                  </p>
                  <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                    Ask about stems, demos, or crew trades directly.
                  </p>
                </div>
              ) : (
                messages.map((msg) => {
                  const mine =
                    msg.sender_id === userId && msg.sender_provider === provider;
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${
                        mine ? 'items-end' : 'items-start'
                      }`}
                    >
                      <div
                        className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words ${
                          mine
                            ? 'bg-[#00F0FF] font-medium text-[#05080d]'
                            : 'border border-zinc-200 bg-zinc-100 text-zinc-900 dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-zinc-100'
                        }`}
                      >
                        {msg.body}
                      </div>
                      <span className="mt-1 px-1 text-[10px] text-zinc-400 dark:text-zinc-500">
                        {formatRelativeTime(msg.created_at)}
                      </span>
                    </div>
                  );
                })
              )}
              <div ref={bottomRef} />
            </div>

            <form
              onSubmit={handleSend}
              className="flex shrink-0 items-center gap-2 border-t border-zinc-200 p-3 dark:border-[#1f2432]"
            >
              <label htmlFor="dm-message-input" className="sr-only">
                Message
              </label>
              <input
                ref={inputRef}
                id="dm-message-input"
                type="text"
                maxLength={1000}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={`Message @${activePartner.username ?? 'member'}...`}
                className="min-h-[44px] flex-1 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#00F0FF] focus:outline-none dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-zinc-100 dark:placeholder:text-zinc-500"
              />
              <button
                type="submit"
                disabled={sending || draft.trim().length === 0}
                aria-label="Send message"
                className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl bg-[#00F0FF] px-3.5 text-xs font-extrabold text-[#05080d] hover:brightness-110 disabled:opacity-50"
              >
                {sending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
              </button>
            </form>
          </>
        ) : (
          <div className="flex-1 overflow-y-auto p-3">
            {loadingThreads ? (
              <div className="space-y-2.5 p-2">
                {[1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-16 animate-pulse rounded-xl bg-zinc-100 dark:bg-[var(--aftloz-bg)]"
                  />
                ))}
              </div>
            ) : threads.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center px-6 text-center">
                <MessageCircle className="h-8 w-8 text-zinc-400 dark:text-zinc-600" />
                <p className="mt-3 text-sm font-bold text-zinc-900 dark:text-white">
                  No direct messages yet
                </p>
                <p className="mt-1 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                  Open any creator&apos;s profile and tap Send DM or add them as a friend to start chatting.
                </p>
              </div>
            ) : (
              <div className="space-y-1.5">
                {threads.map((thread) => (
                  <button
                    key={thread.partnerKey}
                    type="button"
                    onClick={() => setActivePartner(thread.partnerProfile)}
                    className="flex w-full items-center gap-3 rounded-xl border border-transparent p-3 text-left transition-colors hover:border-zinc-200 hover:bg-zinc-50 dark:hover:border-zinc-800 dark:hover:bg-[var(--aftloz-bg)]"
                  >
                    <UserAvatar
                      username={thread.partnerProfile.username}
                      avatarUrl={thread.partnerProfile.avatar_url}
                      size="md"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-bold text-zinc-900 dark:text-white">
                          @{thread.partnerProfile.username ?? 'member'}
                        </span>
                        {thread.lastMessage ? (
                          <span className="shrink-0 text-[10px] text-zinc-400 dark:text-zinc-500">
                            {formatRelativeTime(thread.lastMessage.created_at)}
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-0.5 truncate text-xs text-zinc-500 dark:text-zinc-400">
                        {thread.lastMessage
                          ? thread.lastMessage.body
                          : 'Friends — tap to message'}
                      </p>
                    </div>
                    {thread.unreadCount > 0 ? (
                      <span className="flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-full bg-[#00F0FF] px-1.5 font-mono text-[10px] font-extrabold text-[#05080d]">
                        {thread.unreadCount}
                      </span>
                    ) : null}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}
