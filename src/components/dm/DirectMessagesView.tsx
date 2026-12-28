import {
  ArrowLeft,
  Check,
  CheckCheck,
  Crown,
  Loader2,
  LogIn,
  MessageCircle,
  Search,
  Send,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import {useToast} from '../../context/ToastContext';
import {formatRelativeTime} from '../../lib/formatters';
import {dmMessageSchema} from '../../lib/validation';
import {dmService, isMessageVisibleToUser} from '../../services/dmService';
import {klipyAnalytics} from '../../services/klipyService';
import {buildMemberKey} from '../../services/memberService';
import type {
  AuthProviderType,
  ConversationThread,
  DirectMessageRecord,
  ProfileSummary,
} from '../../types/database';
import {KlipyPicker, type SelectedKlipyMedia} from '../interactions/KlipyPicker';
import {RichMediaAttachment} from '../interactions/RichMediaAttachment';
import {ErrorBoundary} from '../layout/ErrorBoundary';
import {UserAvatar} from '../layout/UserAvatar';

interface DirectMessagesViewProps {
  userId: string | null;
  provider: AuthProviderType | null;
  myUsername?: string | null;
  initialPartner: ProfileSummary | null;
  onlineKeys?: Set<string>;
  onClearInitialPartner?: () => void;
  onUnreadCountChange: (count: number) => void;
  onNavigateToProfile: (username: string) => void;
  onOpenSignIn: (reason?: string) => void;
}

function DirectMessagesInner({
  userId,
  provider,
  myUsername,
  initialPartner,
  onlineKeys,
  onClearInitialPartner,
  onUnreadCountChange,
  onNavigateToProfile,
  onOpenSignIn,
}: DirectMessagesViewProps) {
  const {showError, showSuccess} = useToast();

  const [threads, setThreads] = useState<ConversationThread[]>([]);
  const [loadingThreads, setLoadingThreads] = useState(false);

  const [activePartner, setActivePartner] = useState<ProfileSummary | null>(
    initialPartner,
  );
  const [messages, setMessages] = useState<DirectMessageRecord[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);

  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [showKlipyPicker, setShowKlipyPicker] = useState(false);
  const [attachedMedia, setAttachedMedia] = useState<SelectedKlipyMedia | null>(null);
  const [deletingMsgId, setDeletingMsgId] = useState<string | null>(null);
  const [confirmDeleteThread, setConfirmDeleteThread] = useState(false);
  const [deletingThread, setDeletingThread] = useState(false);
  const [partnerTypingLabel, setPartnerTypingLabel] = useState<string | null>(null);
  const [inboxQuery, setInboxQuery] = useState('');

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const activePartnerRef = useRef<ProfileSummary | null>(activePartner);
  activePartnerRef.current = activePartner;

  const typingSenderRef = useRef<((username: string) => void) | null>(null);
  const lastTypingSentAtRef = useRef(0);
  const typingClearTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (initialPartner) {
      setActivePartner(initialPartner);
      setConfirmDeleteThread(false);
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
    } catch (err) {
      showError('Could not load DMs', err);
    } finally {
      setLoadingThreads(false);
    }
  }, [userId, provider, onUnreadCountChange, showError]);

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
    }, 10000);

    return () => {
      window.clearTimeout(focusTimer);
      window.clearInterval(interval);
    };
  }, [userId, provider, activePartner, loadThread]);

  // Real-time Broadcast Typing Indicators per active chat pair
  useEffect(() => {
    setPartnerTypingLabel(null);
    if (typingClearTimerRef.current) {
      window.clearTimeout(typingClearTimerRef.current);
      typingClearTimerRef.current = null;
    }

    if (!userId || !provider || !activePartner?.id) {
      typingSenderRef.current = null;
      return;
    }

    const partnerProv = (activePartner.provider ?? 'google') as AuthProviderType;
    const sub = dmService.subscribeToTyping(
      userId,
      provider,
      activePartner.id,
      partnerProv,
      (typingUsername) => {
        setPartnerTypingLabel(`@${typingUsername} is typing...`);
        if (typingClearTimerRef.current) {
          window.clearTimeout(typingClearTimerRef.current);
        }
        typingClearTimerRef.current = window.setTimeout(() => {
          setPartnerTypingLabel(null);
        }, 2600);
      },
    );

    typingSenderRef.current = sub.sendTyping;

    return () => {
      typingSenderRef.current = null;
      if (typingClearTimerRef.current) {
        window.clearTimeout(typingClearTimerRef.current);
        typingClearTimerRef.current = null;
      }
      sub.unsubscribe();
    };
  }, [userId, provider, activePartner?.id, activePartner?.provider]);

  // Real-time Postgres INSERT / UPDATE (seen receipts + soft delete) / DELETE
  useEffect(() => {
    if (!userId || !provider) return;

    const belongsToOpenPartner = (
      msg: Partial<DirectMessageRecord>,
      partner: ProfileSummary | null,
    ) => {
      if (!partner) return false;
      const partnerProv = (partner.provider ?? 'google') as AuthProviderType;
      return (
        (msg.sender_id === partner.id &&
          msg.sender_provider === partnerProv &&
          msg.recipient_id === userId &&
          msg.recipient_provider === provider) ||
        (msg.sender_id === userId &&
          msg.sender_provider === provider &&
          msg.recipient_id === partner.id &&
          msg.recipient_provider === partnerProv)
      );
    };

    const unsubscribe = dmService.subscribeToMessages(userId, {
      onInsert: (msg) => {
        if (!isMessageVisibleToUser(msg, userId, provider)) return;
        const currentPartner = activePartnerRef.current;
        if (belongsToOpenPartner(msg, currentPartner) && currentPartner) {
          setPartnerTypingLabel(null);
          setMessages((prev) =>
            prev.some((m) => m.id === msg.id) ? prev : [...prev, msg],
          );
          if (msg.recipient_id === userId && msg.recipient_provider === provider) {
            const partnerProv = (currentPartner.provider ?? 'google') as AuthProviderType;
            void dmService.markThreadAsRead(
              userId,
              provider,
              currentPartner.id,
              partnerProv,
            );
          }
        }
        void refreshConversations();
      },
      onUpdate: (msg) => {
        const currentPartner = activePartnerRef.current;
        if (belongsToOpenPartner(msg, currentPartner)) {
          if (!isMessageVisibleToUser(msg, userId, provider)) {
            setMessages((prev) => prev.filter((m) => m.id !== msg.id));
          } else {
            setMessages((prev) =>
              prev.map((m) => (m.id === msg.id ? {...m, ...msg} : m)),
            );
          }
        }
        void refreshConversations();
      },
      onDelete: (deleted) => {
        setMessages((prev) => prev.filter((m) => m.id !== deleted.id));
        void refreshConversations();
      },
    });

    return unsubscribe;
  }, [userId, provider, refreshConversations]);

  useEffect(() => {
    if (messages.length > 0 || partnerTypingLabel) {
      bottomRef.current?.scrollIntoView({behavior: 'smooth'});
    }
  }, [messages.length, partnerTypingLabel]);

  const normalizedQuery = inboxQuery.trim().toLowerCase();

  const matchesQuery = useCallback(
    (t: ConversationThread) => {
      if (!normalizedQuery) return true;
      const username = (t.partnerProfile?.username ?? '').toLowerCase();
      const displayName = (t.partnerProfile?.display_name ?? '').toLowerCase();
      const preview = (t.lastMessage?.body ?? '').toLowerCase();
      return (
        username.includes(normalizedQuery) ||
        displayName.includes(normalizedQuery) ||
        preview.includes(normalizedQuery)
      );
    },
    [normalizedQuery],
  );

  const activeThreads = useMemo(
    () => threads.filter((t) => t.lastMessage !== null && matchesQuery(t)),
    [threads, matchesQuery],
  );

  const quickStartFriends = useMemo(
    () => threads.filter((t) => t.lastMessage === null && matchesQuery(t)),
    [threads, matchesQuery],
  );

  const lastSentMessageId = useMemo(() => {
    if (!userId || !provider) return null;
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const m = messages[i];
      if (m.sender_id === userId && m.sender_provider === provider) {
        return m.id;
      }
    }
    return null;
  }, [messages, userId, provider]);

  if (!userId || !provider) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-zinc-200 bg-white p-8 text-center dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--aftloz-accent-soft)] text-[var(--aftloz-accent)]">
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
          className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--aftloz-accent)] px-5 text-xs font-extrabold text-[var(--aftloz-accent-contrast)] hover:brightness-110"
        >
          <LogIn className="h-4 w-4" aria-hidden="true" />
          <span>Sign In</span>
        </button>
      </div>
    );
  }

  const handleBackToInbox = () => {
    setActivePartner(null);
    setConfirmDeleteThread(false);
    setMessages([]);
    setPartnerTypingLabel(null);
    onClearInitialPartner?.();
  };

  const handleSelectThread = (partner: ProfileSummary) => {
    setConfirmDeleteThread(false);
    setActivePartner(partner);
  };

  const handleDraftChange = (nextVal: string) => {
    setDraft(nextVal);
    if (!nextVal.trim() || !typingSenderRef.current) return;
    const now = Date.now();
    if (now - lastTypingSentAtRef.current >= 1500) {
      lastTypingSentAtRef.current = now;
      typingSenderRef.current(myUsername ?? 'member');
    }
  };

  const sendDmPayload = async (
    rawBody: string,
    mediaPayload: SelectedKlipyMedia | null,
  ) => {
    if (!activePartner?.id || sending) return;

    const parsed = dmMessageSchema.safeParse({
      body: rawBody,
      mediaUrl: mediaPayload?.url ?? null,
      mediaType: mediaPayload?.type ?? null,
    });
    if (!parsed.success) {
      showError(
        'Invalid message',
        parsed.error.issues[0]?.message ?? 'Check your message.',
      );
      return;
    }

    const partnerProv = (activePartner.provider ?? 'google') as AuthProviderType;
    setSending(true);
    setShowKlipyPicker(false);
    try {
      const created = await dmService.sendMessage(
        userId,
        provider,
        activePartner.id,
        partnerProv,
        parsed.data.body,
        mediaPayload ? {url: mediaPayload.url, type: mediaPayload.type} : null,
      );
      klipyAnalytics.trackEngagement('direct_message', {
        hasMedia: Boolean(mediaPayload?.url),
      });
      setMessages((prev) =>
        prev.some((m) => m.id === created.id) ? prev : [...prev, created],
      );
      setDraft('');
      setAttachedMedia(null);
      void refreshConversations();
    } catch (err) {
      showError('Could not send DM', err);
    } finally {
      setSending(false);
    }
  };

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    await sendDmPayload(draft, attachedMedia);
  };

  const handleUnsendMessage = async (msgId: string) => {
    if (deletingMsgId) return;
    const previous = messages;
    setDeletingMsgId(msgId);
    setMessages((prev) => prev.filter((m) => m.id !== msgId));

    try {
      await dmService.deleteMessage(msgId, userId, provider);
      void refreshConversations();
    } catch (err) {
      setMessages(previous);
      showError('Could not unsend message', err);
    } finally {
      setDeletingMsgId(null);
    }
  };

  const handleDeleteConversation = async () => {
    if (!activePartner?.id || deletingThread) return;
    const partnerProv = (activePartner.provider ?? 'google') as AuthProviderType;
    setDeletingThread(true);

    try {
      await dmService.deleteConversation(
        userId,
        provider,
        activePartner.id,
        partnerProv,
      );
      setThreads((prev) =>
        prev.filter(
          (t) =>
            !(t.partnerId === activePartner.id && t.partnerProvider === partnerProv),
        ),
      );
      showSuccess('Conversation deleted');
      handleBackToInbox();
      void refreshConversations();
    } catch (err) {
      showError('Could not delete conversation', err);
    } finally {
      setDeletingThread(false);
    }
  };

  const renderThreadButton = (thread: ConversationThread) => {
    const partner = thread.partnerProfile;
    if (!partner) return null;
    const isSelected =
      activePartner?.id === thread.partnerId &&
      (activePartner?.provider ?? 'google') === thread.partnerProvider;
    const isVip = partner.is_owner === true;
    const isOnline = Boolean(
      onlineKeys?.has(buildMemberKey(thread.partnerId, thread.partnerProvider)),
    );
    const sentByMe =
      thread.lastMessage?.sender_id === userId &&
      thread.lastMessage?.sender_provider === provider;

    return (
      <button
        key={thread.partnerKey}
        type="button"
        onClick={() => handleSelectThread(partner)}
        className={`aftloz-touch flex min-h-[56px] w-full items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors ${
          isSelected
            ? 'border-[var(--aftloz-accent-border)] bg-[var(--aftloz-accent-soft)]'
            : 'border-transparent hover:border-zinc-200 hover:bg-zinc-50 dark:hover:border-zinc-800 dark:hover:bg-[var(--aftloz-bg)]'
        }`}
      >
        <div className="relative shrink-0">
          <UserAvatar
            username={partner.username}
            avatarUrl={partner.avatar_url}
            size="sm"
            className={isVip ? 'border-[#C9B086]' : ''}
          />
          {isOnline ? (
            <span
              aria-label="Online"
              className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-white bg-[#A9C2B2] dark:border-[#11141c]"
            />
          ) : null}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1.5">
            <span className="flex min-w-0 items-center gap-1 truncate text-xs font-bold text-zinc-900 dark:text-white">
              <span className="truncate">@{partner.username ?? 'member'}</span>
              {isVip ? (
                <Crown className="h-3 w-3 shrink-0 text-[#C9B086]" />
              ) : null}
            </span>
            {thread.lastMessage ? (
              <span className="shrink-0 text-[10px] text-zinc-400 dark:text-[#a1a1aa]">
                {formatRelativeTime(thread.lastMessage.created_at)}
              </span>
            ) : null}
          </div>
          <p className="mt-0.5 truncate text-[11px] text-zinc-500 dark:text-zinc-400">
            {thread.lastMessage
              ? `${sentByMe ? 'You: ' : ''}${
                  thread.lastMessage.body ||
                  (thread.lastMessage.media_type === 'sticker'
                    ? 'Sent a sticker'
                    : thread.lastMessage.media_url
                      ? 'Sent a GIF'
                      : '')
                }`
              : 'Tap to start chat'}
          </p>
        </div>
        {thread.unreadCount > 0 && !(sentByMe && thread.lastMessage?.is_read) ? (
          <span
            aria-label={`${thread.unreadCount} unread`}
            className="h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--aftloz-accent)]"
          />
        ) : null}
      </button>
    );
  };

  const activePartnerOnline = Boolean(
    activePartner?.id &&
      onlineKeys?.has(
        buildMemberKey(activePartner.id, activePartner.provider ?? 'google'),
      ),
  );

  return (
    <section
      aria-label="Direct Messages"
      className="flex h-[calc(100dvh-9.25rem)] min-h-[420px] overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm md:h-[calc(100dvh-6.25rem)] dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]"
    >
      {/* Left Pane: Inbox & Message a Friend */}
      <div
        className={`w-full flex-col border-zinc-200 md:flex md:w-76 md:shrink-0 md:border-r dark:border-[#1f2432] ${
          activePartner ? 'hidden md:flex' : 'flex'
        }`}
      >
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-zinc-200 px-4 dark:border-[#1f2432]">
          <div className="flex items-center gap-2">
            <MessageCircle className="h-4 w-4 text-[var(--aftloz-accent)]" aria-hidden="true" />
            <h1 className="font-display text-sm font-extrabold text-zinc-900 dark:text-white">
              Inbox
            </h1>
          </div>
          {activeThreads.length > 0 ? (
            <span className="rounded-md bg-zinc-100 px-1.5 py-0.5 font-mono text-[11px] font-bold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
              {activeThreads.length}
            </span>
          ) : null}
        </div>

        <div className="shrink-0 border-b border-zinc-200 px-3 py-2 dark:border-[#1f2432]">
          <div className="relative flex items-center">
            <Search
              className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-zinc-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={inboxQuery}
              onChange={(e) => setInboxQuery(e.target.value)}
              placeholder="Search conversations..."
              aria-label="Search conversations"
              className="h-8 w-full rounded-lg border border-zinc-200/80 bg-zinc-50 pl-8 pr-7 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[var(--aftloz-accent)] focus:outline-none dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-100"
            />
            {inboxQuery ? (
              <button
                type="button"
                onClick={() => setInboxQuery('')}
                aria-label="Clear search"
                className="absolute right-2 rounded p-0.5 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
              >
                <X className="h-3 w-3" />
              </button>
            ) : null}
          </div>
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
              <p className="mt-3 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                No conversations yet
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                Add friends or tap &apos;Send DM&apos; on any member profile to start chatting.
              </p>
            </div>
          ) : activeThreads.length === 0 && quickStartFriends.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center px-4 text-center">
              <Search className="h-6 w-6 text-zinc-400 dark:text-zinc-600" />
              <p className="mt-2.5 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                No matching chats
              </p>
              <button
                type="button"
                onClick={() => setInboxQuery('')}
                className="mt-2 text-[11px] font-semibold text-[var(--aftloz-accent)] hover:underline"
              >
                Clear search
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {activeThreads.length > 0 ? (
                <div className="space-y-1">
                  <p className="px-2 pt-1 text-[10px] font-extrabold uppercase tracking-wider text-zinc-400 dark:text-[#a1a1aa]">
                    Conversations
                  </p>
                  {activeThreads.map(renderThreadButton)}
                </div>
              ) : null}

              {quickStartFriends.length > 0 ? (
                <div className="space-y-1">
                  <p className="flex items-center gap-1.5 px-2 pt-1 text-[10px] font-extrabold uppercase tracking-wider text-zinc-400 dark:text-[#a1a1aa]">
                    <UserPlus className="h-3 w-3 text-[var(--aftloz-accent)]" />
                    <span>Message a Friend</span>
                  </p>
                  {quickStartFriends.map(renderThreadButton)}
                </div>
              ) : null}
            </div>
          )}
        </div>
      </div>

      {/* Right Pane: Active Chat View */}
      <div
        className={`min-w-0 flex-1 flex-col ${
          activePartner ? 'flex' : 'hidden md:flex'
        }`}
      >
        {activePartner ? (
          <>
            <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-zinc-200 px-3 sm:px-4 dark:border-[#1f2432]">
              <div className="flex min-w-0 items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleBackToInbox}
                  aria-label="Back to inbox"
                  className="aftloz-touch flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-zinc-600 hover:bg-zinc-100 md:hidden dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <div className="relative shrink-0">
                  <UserAvatar
                    username={activePartner.username}
                    avatarUrl={activePartner.avatar_url}
                    size="sm"
                    className={activePartner.is_owner ? 'border-[#C9B086]' : ''}
                  />
                  {activePartnerOnline ? (
                    <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-white bg-[#A9C2B2] dark:border-[#11141c]" />
                  ) : null}
                </div>
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => {
                      if (activePartner.username) {
                        onNavigateToProfile(activePartner.username);
                      }
                    }}
                    className="flex min-w-0 items-center gap-1.5 truncate text-left font-display text-sm font-extrabold text-zinc-900 hover:text-zinc-600 dark:text-zinc-300 dark:text-white dark:hover:text-[var(--aftloz-accent)]"
                  >
                    <span className="truncate">
                      @{activePartner.username ?? 'member'}
                    </span>
                    {activePartner.is_owner ? (
                      <Crown className="h-3.5 w-3.5 shrink-0 text-[#C9B086]" />
                    ) : null}
                  </button>
                  <p className="text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
                    {activePartnerOnline ? 'Online now' : 'Offline'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setConfirmDeleteThread((prev) => !prev)}
                aria-label="Delete conversation"
                title="Delete Conversation"
                className={`aftloz-touch inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition-colors ${
                  confirmDeleteThread
                    ? 'border-[#B87A70] bg-[#B87A70]/15 text-[#B87A70]'
                    : 'border-zinc-200 text-zinc-500 hover:border-[#B87A70]/45 hover:bg-[#B87A70]/10 hover:text-[#B87A70] dark:border-zinc-800 dark:text-zinc-400'
                }`}
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Delete Chat</span>
              </button>
            </div>

            {confirmDeleteThread ? (
              <div
                role="alertdialog"
                aria-label="Confirm delete conversation"
                className="flex flex-wrap items-center justify-between gap-2 border-b border-[#B87A70]/35 bg-[#B87A70]/10 px-4 py-2.5"
              >
                <p className="text-xs font-bold text-rose-900 dark:text-[#D19E95]">
                  Delete conversation with @{activePartner.username ?? 'member'} for you?
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={deletingThread}
                    onClick={() => setConfirmDeleteThread(false)}
                    className="min-h-[34px] rounded-lg border border-zinc-300 bg-white px-3 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={deletingThread}
                    onClick={() => void handleDeleteConversation()}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#B87A70] px-3 text-xs font-extrabold text-white hover:brightness-110 disabled:opacity-50"
                  >
                    {deletingThread ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                    <span>Delete Conversation</span>
                  </button>
                </div>
              </div>
            ) : null}

            <div className="flex-1 overflow-y-auto p-4">
              {loadingMessages ? (
                <div className="flex h-full items-center justify-center">
                  <Loader2 className="h-5 w-5 animate-spin text-[var(--aftloz-accent)]" />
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
                messages.map((msg, idx) => {
                  const mine =
                    msg.sender_id === userId && msg.sender_provider === provider;
                  const prevMsg = idx > 0 ? messages[idx - 1] : null;
                  const nextMsg = idx < messages.length - 1 ? messages[idx + 1] : null;
                  const sameSenderAsPrev = Boolean(
                    prevMsg &&
                      prevMsg.sender_id === msg.sender_id &&
                      prevMsg.sender_provider === msg.sender_provider,
                  );
                  const sameSenderAsNext = Boolean(
                    nextMsg &&
                      nextMsg.sender_id === msg.sender_id &&
                      nextMsg.sender_provider === msg.sender_provider,
                  );
                  const isLastSent = msg.id === lastSentMessageId;

                  return (
                    <div
                      key={msg.id}
                      className={`aftloz-chat-enter group flex flex-col ${
                        sameSenderAsPrev ? 'mt-1' : 'mt-3.5'
                      } ${mine ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`flex max-w-[85%] items-end gap-1.5 ${
                          mine ? 'flex-row-reverse' : 'flex-row'
                        }`}
                      >
                        {!mine ? (
                          <div className="w-7 shrink-0">
                            {!sameSenderAsNext ? (
                              <UserAvatar
                                username={activePartner.username}
                                avatarUrl={activePartner.avatar_url}
                                size="xs"
                              />
                            ) : null}
                          </div>
                        ) : null}

                        <div
                          className={`rounded-2xl px-3.5 py-2 text-sm leading-relaxed whitespace-pre-wrap break-words ${
                            mine
                              ? `bg-[var(--aftloz-accent)] font-medium text-[var(--aftloz-accent-contrast)] ${
                                  sameSenderAsNext ? 'rounded-br-md' : ''
                                }`
                              : `border border-zinc-200 bg-zinc-100 text-zinc-900 dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-zinc-100 ${
                                  sameSenderAsNext ? 'rounded-bl-md' : ''
                                }`
                          }`}
                        >
                          {msg.body ? <div>{msg.body}</div> : null}
                          <RichMediaAttachment
                            mediaUrl={msg.media_url}
                            mediaType={msg.media_type}
                            compact
                          />
                        </div>

                        {mine ? (
                          <button
                            type="button"
                            disabled={deletingMsgId === msg.id}
                            onClick={() => void handleUnsendMessage(msg.id)}
                            aria-label="Unsend message"
                            title="Unsend message"
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-zinc-400 opacity-75 transition-opacity hover:bg-[#B87A70]/15 hover:text-[#B87A70] sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                      </div>

                      {!sameSenderAsNext || isLastSent ? (
                        <div
                          className={`mt-1 flex items-center gap-1.5 text-[10px] text-zinc-400 dark:text-[#a1a1aa] ${
                            mine ? 'pr-1' : 'pl-8'
                          }`}
                        >
                          <span>{formatRelativeTime(msg.created_at)}</span>
                          {isLastSent ? (
                            msg.is_read ? (
                              <span className="inline-flex items-center gap-0.5 font-bold text-[var(--aftloz-accent)]">
                                <CheckCheck className="h-3 w-3" />
                                <span>Seen</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-0.5">
                                <Check className="h-3 w-3" />
                                <span>Sent</span>
                              </span>
                            )
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  );
                })
              )}

              {partnerTypingLabel ? (
                <div className="mt-3 flex items-center gap-2 pl-8 text-xs font-semibold text-[var(--aftloz-accent)]">
                  <span className="inline-flex gap-0.5">
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-current [animation-delay:0ms]" />
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-current [animation-delay:150ms]" />
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-current [animation-delay:300ms]" />
                  </span>
                  <span>{partnerTypingLabel}</span>
                </div>
              ) : null}

              <div ref={bottomRef} />
            </div>

            <form
              onSubmit={handleSend}
              className="shrink-0 space-y-2 border-t border-zinc-200 p-3 dark:border-[#1f2432]"
            >
              {attachedMedia ? (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200/80 bg-zinc-50 px-2.5 py-1.5 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)]">
                  <div className="flex min-w-0 items-center gap-2">
                    <img
                      src={attachedMedia.url}
                      alt={attachedMedia.title}
                      referrerPolicy="no-referrer"
                      className="h-9 w-9 shrink-0 rounded-lg object-cover"
                    />
                    <span className="truncate text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">
                      {attachedMedia.type === 'sticker' ? 'Sticker' : 'GIF'}:{' '}
                      {attachedMedia.title}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAttachedMedia(null)}
                    aria-label="Remove attachment"
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-200/60 hover:text-zinc-900 dark:hover:bg-white/[0.08] dark:hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : null}

              <div className="flex items-center gap-2">
                <KlipyPicker
                  isOpen={showKlipyPicker}
                  customerId={userId}
                  onToggle={() => setShowKlipyPicker((prev) => !prev)}
                  onClose={() => setShowKlipyPicker(false)}
                  onSelectMedia={(media) => void sendDmPayload(draft, media)}
                />
                <label htmlFor="dm-view-input" className="sr-only">
                  Message
                </label>
                <input
                  ref={inputRef}
                  id="dm-view-input"
                  type="text"
                  maxLength={1000}
                  value={draft}
                  onChange={(e) => handleDraftChange(e.target.value)}
                  placeholder={`Message @${activePartner.username ?? 'member'}...`}
                  className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[var(--aftloz-accent)] focus:outline-none dark:border-zinc-800 dark:bg-[var(--aftloz-bg)] dark:text-zinc-100 dark:placeholder:text-[#a1a1aa]"
                />
                <button
                  type="submit"
                  disabled={sending || (draft.trim().length === 0 && !attachedMedia)}
                  aria-label="Send message"
                  className="aftloz-touch flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl bg-[var(--aftloz-accent)] px-3.5 text-xs font-extrabold text-[var(--aftloz-accent-contrast)] hover:brightness-110 disabled:opacity-50"
                >
                  {sending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                </button>
              </div>
            </form>
          </>
        ) : (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center">
            <MessageCircle className="h-10 w-10 text-zinc-400 dark:text-zinc-600" />
            <p className="mt-3 font-display text-sm font-bold text-zinc-900 dark:text-white">
              Select a conversation
            </p>
            <p className="mt-1 max-w-xs text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
              Choose a conversation or friend from your inbox to start messaging.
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
