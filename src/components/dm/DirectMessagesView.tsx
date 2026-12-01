import {
  ArrowLeft,
  Crown,
  Loader2,
  LogIn,
  MessageCircle,
  Send,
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
import {ErrorBoundary} from '../layout/ErrorBoundary';
import {UserAvatar} from '../layout/UserAvatar';

interface DirectMessagesViewProps {
  userId: string | null;
  provider: AuthProviderType | null;
  initialPartner: ProfileSummary | null;
  onUnreadCountChange: (count: number) => void;
  onNavigateToProfile: (username: string) => void;
  onOpenSignIn: (reason?: string) => void;
}

function DirectMessagesInner({
  userId,
  provider,
  initialPartner,
  onUnreadCountChange,
  onNavigateToProfile,
  onOpenSignIn,
}: DirectMessagesViewProps) {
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
    if (initialPartner) {
      setActivePartner(initialPartner);
    }
  }, [initialPartner]);

  const refreshConversations = useCallback(async () => {
    if (!userId || !provider) {
      setThreads([]);
      return;
    }
    setLoadingThreads(true);
    try {
      const list = await dmService.fetchConversations(userId, provider);
      const safeList = Array.isArray(list) ? list : [];
      setThreads(safeList);
      onUnreadCountChange(
        safeList.reduce((acc, t) => acc + (t?.unreadCount ?? 0), 0),
      );
      if (!activePartner && !initialPartner && safeList.length > 0) {
        setActivePartner(safeList[0]?.partnerProfile ?? null);
      }
    } catch (err) {
      showError('Could not load DMs', err);
    } finally {
      setLoadingThreads(false);
    }
  }, [
    userId,
    provider,
    activePartner,
    initialPartner,
    onUnreadCountChange,
    showError,
  ]);

  const loadThread = useCallback(
    async (partner: ProfileSummary, silent = false) => {
      if (!userId || !provider || !partner?.id) return;
      const partnerProv = (partner.provider ?? 'google') as AuthProviderType;
      if (!silent) setLoadingMessages(true);
      try {
        const list = await dmService.fetchThreadMessages(
          userId,
          provider,
          partner.id,
          partnerProv,
        );
        setMessages(Array.isArray(list) ? list : []);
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
            next.reduce((acc, t) => acc + (t.unreadCount ?? 0), 0),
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
    void refreshConversations();
  }, [refreshConversations]);

  useEffect(() => {
    if (!userId || !provider || !activePartner?.id) return;
    void loadThread(activePartner, false);
    const focusTimer = window.setTimeout(() => inputRef.current?.focus(), 80);

    const interval = window.setInterval(() => {
      void loadThread(activePartner, true);
    }, 6000);

    return () => {
      window.clearTimeout(focusTimer);
      window.clearInterval(interval);
    };
  }, [userId, provider, activePartner, loadThread]);

  useEffect(() => {
    if (!userId || !provider) return;
    const unsubscribe = dmService.subscribeToMessages(userId, (msg) => {
      if (!msg) return;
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
  }, [userId, provider, activePartner, refreshConversations]);

  useEffect(() => {
    if (messages.length > 0) {
      bottomRef.current?.scrollIntoView({behavior: 'smooth'});
    }
  }, [messages.length]);

  if (!userId || !provider) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-zinc-200 bg-white p-8 text-center dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#00F0FF]/15 text-[#00F0FF]">
          <MessageCircle className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="mt-4 font-display text-xl font-extrabold text-zinc-900 dark:text-white">
          Direct Messages
        </h1>
        <p className="mt-1.5 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
          Sign in with Discord or Google to message friends and trade demos directly.
        </p>
        <button
          type="button"
          onClick={() =>
            onOpenSignIn('Sign in with Discord or Google to send direct messages.')
          }
          className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#00F0FF] px-5 text-xs font-extrabold text-[#05080d] hover:brightness-110"
        >
          <LogIn className="h-4 w-4" aria-hidden="true" />
          <span>Sign In</span>
        </button>
      </div>
    );
  }

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    if (!activePartner?.id || sending) return;

    const parsed = dmMessageSchema.safeParse({body: draft});
    if (!parsed.success) {
      showError(
        'Invalid message',
        parsed.error.issues[0]?.message ?? 'Check your message.',
      );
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
    <section
      aria-label="Direct Messages"
      className="flex h-[calc(100vh-8.5rem)] min-h-[460px] overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm md:h-[calc(100vh-7rem)] dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]"
    >
      {/* Left Pane: Conversation List */}
      <div
        className={`w-full flex-col border-zinc-200 md:flex md:w-72 md:shrink-0 md:border-r dark:border-[#1f2432] ${
          activePartner ? 'hidden md:flex' : 'flex'
        }`}
      >
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-zinc-200 px-4 dark:border-[#1f2432]">
          <div className="flex items-center gap-2">
            <MessageCircle className="h-4 w-4 text-[#00F0FF]" aria-hidden="true" />
            <h1 className="font-display text-sm font-extrabold text-zinc-900 dark:text-white">
              Direct Messages
            </h1>
          </div>
          {threads.length > 0 ? (
            <span className="rounded-md bg-zinc-100 px-1.5 py-0.5 font-mono text-[11px] font-bold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
              {threads.length}
            </span>
          ) : null}
        </div>

        <div className="flex-1 overflow-y-auto p-2">
          {loadingThreads ? (
            <div className="space-y-2 p-2">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-14 animate-pulse rounded-xl bg-zinc-100 dark:bg-[var(--aftloz-bg)]"
                />
              ))}
            </div>
          ) : threads.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center px-4 text-center">
              <MessageCircle className="h-8 w-8 text-zinc-400 dark:text-zinc-600" />
              <p className="mt-3 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                No conversations yet. Add friends or click &apos;Send DM&apos; on a profile to start talking!
              </p>
            </div>
          ) : (
            <div className="space-y-1">
              {threads.map((thread) => {
                const partner = thread.partnerProfile;
                if (!partner) return null;
                const isSelected =
                  activePartner?.id === thread.partnerId &&
                  (activePartner?.provider ?? 'google') === thread.partnerProvider;
                const isVip = partner.is_owner === true;

                return (
                  <button
                    key={thread.partnerKey}
                    type="button"
                    onClick={() => setActivePartner(partner)}
                    className={`flex w-full items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                      isSelected
                        ? 'border-[#00F0FF]/45 bg-[#00F0FF]/10'
                        : 'border-transparent hover:border-zinc-200 hover:bg-zinc-50 dark:hover:border-zinc-800 dark:hover:bg-[var(--aftloz-bg)]'
                    }`}
                  >
                    <UserAvatar
                      username={partner.username}
                      avatarUrl={partner.avatar_url}
                      size="sm"
                      className={isVip ? 'border-[#FFB800]' : ''}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="flex min-w-0 items-center gap-1 truncate text-xs font-bold text-zinc-900 dark:text-white">
                          <span className="truncate">
                            @{partner.username ?? 'member'}
                          </span>
                          {isVip ? (
                            <Crown className="h-3 w-3 shrink-0 text-[#FFB800]" />
                          ) : null}
                        </span>
                        {thread.lastMessage ? (
                          <span className="shrink-0 text-[10px] text-zinc-400 dark:text-zinc-500">
                            {formatRelativeTime(thread.lastMessage.created_at)}
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                        {thread.lastMessage?.body ?? 'Friends — tap to message'}
                      </p>
                    </div>
                    {thread.unreadCount > 0 ? (
                      <span
                        aria-label={`${thread.unreadCount} unread`}
                        className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#00F0FF] shadow-[0_0_8px_rgba(0,240,255,0.8)]"
                      />
                    ) : null}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Right Pane: Active Chat Timeline */}
      <div
        className={`min-w-0 flex-1 flex-col ${
          activePartner ? 'flex' : 'hidden md:flex'
        }`}
      >
        {activePartner ? (
          <>
            <div className="flex h-14 shrink-0 items-center justify-between border-b border-zinc-200 px-4 dark:border-[#1f2432]">
              <div className="flex min-w-0 items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setActivePartner(null)}
                  aria-label="Back to conversations"
                  className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl text-zinc-600 hover:bg-zinc-100 md:hidden dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <UserAvatar
                  username={activePartner.username}
                  avatarUrl={activePartner.avatar_url}
                  size="sm"
                  className={activePartner.is_owner ? 'border-[#FFB800]' : ''}
                />
                <button
                  type="button"
                  onClick={() => {
                    if (activePartner.username) {
                      onNavigateToProfile(activePartner.username);
                    }
                  }}
                  className="flex min-w-0 items-center gap-1.5 truncate text-left font-display text-sm font-extrabold text-zinc-900 hover:text-cyan-600 dark:text-white dark:hover:text-[#00F0FF]"
                >
                  <span className="truncate">
                    @{activePartner.username ?? 'member'}
                  </span>
                  {activePartner.is_owner ? (
                    <Crown className="h-3.5 w-3.5 shrink-0 text-[#FFB800]" />
                  ) : null}
                </button>
              </div>
            </div>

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
                    Ask about stems, demos, or trades directly.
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
              <label htmlFor="dm-view-input" className="sr-only">
                Message
              </label>
              <input
                ref={inputRef}
                id="dm-view-input"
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
          <div className="flex h-full flex-col items-center justify-center px-6 text-center">
            <MessageCircle className="h-10 w-10 text-zinc-400 dark:text-zinc-600" />
            <p className="mt-3 font-display text-sm font-bold text-zinc-900 dark:text-white">
              Select a conversation
            </p>
            <p className="mt-1 max-w-xs text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
              No conversations yet. Add friends or click &apos;Send DM&apos; on a profile to start talking!
            </p>
          </div>
        )}
      </div>
    </section>
  );
}

export function DirectMessagesView(props: DirectMessagesViewProps) {
  return (
    <ErrorBoundary fallbackTitle="Direct Messages hit an error">
      <DirectMessagesInner {...props} />
    </ErrorBoundary>
  );
}
