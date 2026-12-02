import {
  ArrowLeftRight,
  Check,
  Clock,
  Download,
  Inbox,
  Loader2,
  Lock,
  LogIn,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import {useCallback, useEffect, useMemo, useState} from 'react';
import {useToast} from '../../context/ToastContext';
import {formatRelativeTime} from '../../lib/formatters';
import {getDisplayName} from '../../lib/profileDisplay';
import {downloadAudioFile, tradeService} from '../../services/tradeService';
import type {
  AuthProviderType,
  TradeOfferWithDetails,
} from '../../types/database';
import {ProviderBadge} from '../layout/ProviderBadge';
import {UserAvatar} from '../layout/UserAvatar';

interface TradesViewProps {
  userId: string | null;
  provider: AuthProviderType | null;
  isOwnerActor?: boolean;
  onNavigateToProfile: (username: string) => void;
  onOpenSignIn: (reason: string) => void;
  embedded?: boolean;
}

type TradesSubTab = 'incoming' | 'sent' | 'completed';

export function TradesView({
  userId,
  provider,
  isOwnerActor = false,
  onNavigateToProfile,
  onOpenSignIn,
  embedded = false,
}: TradesViewProps) {
  const {showError, showSuccess} = useToast();
  const [subTab, setSubTab] = useState<TradesSubTab>('incoming');
  const [offers, setOffers] = useState<TradeOfferWithDetails[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);

  const loadTrades = useCallback(
    async (silent = false) => {
      if (!userId || !provider) {
        setOffers([]);
        return;
      }
      if (!silent) setLoading(true);
      try {
        const list = await tradeService.fetchTradesForUser(userId, provider);
        setOffers(list);
      } catch (err) {
        if (!silent) showError('Could not load trades', err);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [userId, provider, showError],
  );

  useEffect(() => {
    void loadTrades(false);
  }, [loadTrades]);

  useEffect(() => {
    if (!userId || !provider) return;
    return tradeService.subscribeToTradesRealtime(userId, provider, () => {
      void loadTrades(true);
    });
  }, [userId, provider, loadTrades]);

  const incomingOffers = useMemo(
    () =>
      offers.filter(
        (o) =>
          o.recipient_id === userId &&
          o.recipient_provider === provider &&
          o.status === 'pending',
      ),
    [offers, userId, provider],
  );

  const sentOffers = useMemo(
    () =>
      offers.filter(
        (o) =>
          o.sender_id === userId &&
          o.sender_provider === provider &&
          o.status !== 'accepted',
      ),
    [offers, userId, provider],
  );

  const completedTrades = useMemo(
    () => offers.filter((o) => o.status === 'accepted'),
    [offers],
  );

  const handleRespond = async (
    offer: TradeOfferWithDetails,
    status: 'accepted' | 'declined',
  ) => {
    if (!userId || !provider) return;
    setBusyId(offer.id);
    try {
      await tradeService.respondToTradeOffer({
        offer,
        status,
        responderId: userId,
        responderProvider: provider,
        isOwnerActor,
      });
      setOffers((prev) =>
        prev.map((o) => (o.id === offer.id ? {...o, status} : o)),
      );
      showSuccess(
        status === 'accepted' ? 'Trade accepted' : 'Trade declined',
        status === 'accepted' ? 'Audio downloads are now unlocked.' : undefined,
      );
      if (status === 'accepted') setSubTab('completed');
    } catch (err) {
      showError('Could not update trade', err);
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteOffer = async (offerId: string) => {
    setBusyId(offerId);
    try {
      await tradeService.deleteTradeOffer(offerId);
      setOffers((prev) => prev.filter((o) => o.id !== offerId));
      showSuccess('Trade offer removed');
    } catch (err) {
      showError('Could not remove offer', err);
    } finally {
      setBusyId(null);
    }
  };

  const handleDownload = async (key: string, url: string, title: string) => {
    setDownloadingKey(key);
    try {
      await downloadAudioFile(url, title);
    } catch (err) {
      showError('Download failed', err);
    } finally {
      setDownloadingKey(null);
    }
  };

  if (!userId || !provider) {
    return (
      <section className="mx-auto max-w-2xl rounded-2xl border border-zinc-200 bg-white p-8 text-center dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[#00F0FF]/35 bg-[#00F0FF]/10 text-[#00F0FF]">
          <ArrowLeftRight className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 className="mt-4 font-display text-xl font-extrabold text-zinc-900 dark:text-white">
          Sign in to trade tracks
        </h2>
        <p className="mt-1.5 text-sm text-zinc-500 dark:text-zinc-400">
          Swap audio files with other creators and unlock downloads when both sides accept.
        </p>
        <button
          type="button"
          onClick={() => onOpenSignIn('Sign in to send and manage audio trades.')}
          className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#00F0FF] px-5 text-sm font-extrabold text-[#05080d] hover:brightness-110"
        >
          <LogIn className="h-4 w-4" />
          <span>Sign In</span>
        </button>
      </section>
    );
  }

  const displayed =
    subTab === 'incoming'
      ? incomingOffers
      : subTab === 'sent'
        ? sentOffers
        : completedTrades;

  return (
    <section
      aria-label="Trades"
      className={embedded ? 'space-y-4' : 'mx-auto max-w-4xl space-y-5'}
    >
      {!embedded ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-white p-5 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#00F0FF]/40 bg-[#00F0FF]/12 text-cyan-700 dark:text-[#00F0FF]">
              <ArrowLeftRight className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="font-display text-xl font-extrabold text-zinc-900 dark:text-white">
                Trades
              </h1>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Swap tracks with other creators. Accepted trades unlock audio downloads.
              </p>
            </div>
          </div>
        </div>
      ) : null}

      <div
        role="tablist"
        aria-label="Trade categories"
        className="grid grid-cols-3 gap-1.5 rounded-2xl border border-zinc-200 bg-zinc-100 p-1.5 dark:border-[#1f2432] dark:bg-[#11141c]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'incoming'}
          onClick={() => setSubTab('incoming')}
          className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl px-2.5 text-xs font-bold transition-all whitespace-nowrap ${
            subTab === 'incoming'
              ? 'bg-white text-zinc-900 shadow-sm dark:border dark:border-[#00F0FF]/40 dark:bg-[#090a0f] dark:text-white'
              : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
          }`}
        >
          <Inbox className="h-4 w-4 shrink-0 text-[#00F0FF]" />
          <span>Incoming</span>
          {incomingOffers.length > 0 ? (
            <span className="rounded-md bg-[#00F0FF] px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-[#05080d]">
              {incomingOffers.length}
            </span>
          ) : null}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'sent'}
          onClick={() => setSubTab('sent')}
          className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl px-2.5 text-xs font-bold transition-all whitespace-nowrap ${
            subTab === 'sent'
              ? 'bg-white text-zinc-900 shadow-sm dark:border dark:border-[#FFB800]/40 dark:bg-[#090a0f] dark:text-white'
              : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
          }`}
        >
          <Send className="h-4 w-4 shrink-0 text-[#FFB800]" />
          <span>Sent ({sentOffers.length})</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'completed'}
          onClick={() => setSubTab('completed')}
          className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl px-2.5 text-xs font-bold transition-all whitespace-nowrap ${
            subTab === 'completed'
              ? 'bg-white text-zinc-900 shadow-sm dark:border dark:border-emerald-400/40 dark:bg-[#090a0f] dark:text-white'
              : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
          }`}
        >
          <Check className="h-4 w-4 shrink-0 text-emerald-500" />
          <span>Completed ({completedTrades.length})</span>
        </button>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="h-32 animate-pulse rounded-2xl border border-zinc-200 bg-white dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]"
            />
          ))}
        </div>
      ) : displayed.length === 0 ? (
        <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]">
          <p className="font-display text-base font-bold text-zinc-900 dark:text-white">
            {subTab === 'incoming'
              ? 'No incoming offers'
              : subTab === 'sent'
                ? 'No pending sent offers'
                : 'No completed trades yet'}
          </p>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            Hit the Trade button on any demo in the feed to offer a track swap.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {displayed.map((offer) => {
            const isIncoming =
              offer.recipient_id === userId && offer.recipient_provider === provider;
            const otherProfile = isIncoming ? offer.senderProfile : offer.recipientProfile;
            const otherUsername = otherProfile?.username;
            const busy = busyId === offer.id;
            const targetAudioAvailable =
              offer.targetTrack &&
              offer.targetTrack.media_type === 'audio' &&
              offer.targetTrack.audio_url;

            return (
              <article
                key={offer.id}
                className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 dark:border-[#1f2432] dark:bg-[var(--aftloz-surface)]"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => otherUsername && onNavigateToProfile(otherUsername)}
                    className="flex min-w-0 items-center gap-3 text-left hover:opacity-85"
                  >
                    <UserAvatar
                      username={otherUsername}
                      avatarUrl={otherProfile?.avatar_url}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-sm font-bold text-zinc-900 dark:text-white">
                          {isIncoming ? 'From ' : 'To '}
                          {getDisplayName(otherProfile)}
                        </span>
                        <ProviderBadge provider={otherProfile?.provider} compact />
                      </div>
                      <p className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                        {formatRelativeTime(offer.created_at)}
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide ${
                        offer.status === 'accepted'
                          ? 'border-emerald-500/45 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                          : offer.status === 'declined'
                            ? 'border-[#FF4D5A]/45 bg-[#FF4D5A]/12 text-[#FF4D5A]'
                            : 'border-amber-500/45 bg-amber-500/12 text-amber-700 dark:text-[#FFB800]'
                      }`}
                    >
                      {offer.status}
                    </span>

                    {offer.status !== 'pending' || !isIncoming ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDeleteOffer(offer.id)}
                        aria-label="Delete trade record"
                        className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg text-zinc-400 hover:bg-[#FF4D5A]/12 hover:text-[#FF4D5A] disabled:opacity-40"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    ) : null}
                  </div>
                </div>

                <div className="mt-3.5 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-[var(--aftloz-bg)]">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                      Offered Track
                    </p>
                    <p className="mt-0.5 truncate text-sm font-bold text-zinc-900 dark:text-white">
                      {offer.offered_title}
                    </p>
                    {(isIncoming || offer.status === 'accepted') ? (
                      <audio
                        src={offer.offered_audio_url}
                        controls
                        preload="metadata"
                        className="mt-2.5 h-9 w-full"
                      />
                    ) : null}
                    {offer.status === 'accepted' ? (
                      <button
                        type="button"
                        disabled={downloadingKey === `${offer.id}:offered`}
                        onClick={() =>
                          void handleDownload(
                            `${offer.id}:offered`,
                            offer.offered_audio_url,
                            offer.offered_title,
                          )
                        }
                        className="mt-2.5 flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#00F0FF] px-3 text-xs font-extrabold text-[#05080d] hover:brightness-110 disabled:opacity-50"
                      >
                        {downloadingKey === `${offer.id}:offered` ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Download className="h-3.5 w-3.5" />
                        )}
                        <span>Download Audio</span>
                      </button>
                    ) : null}
                  </div>

                  <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-[var(--aftloz-bg)]">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                      Requested Demo
                    </p>
                    <p className="mt-0.5 truncate text-sm font-bold text-zinc-900 dark:text-white">
                      {offer.targetTrack?.title ?? 'Track'}
                    </p>
                    {offer.status === 'accepted' && targetAudioAvailable ? (
                      <>
                        <audio
                          src={offer.targetTrack!.audio_url}
                          controls
                          preload="metadata"
                          className="mt-2.5 h-9 w-full"
                        />
                        <button
                          type="button"
                          disabled={downloadingKey === `${offer.id}:target`}
                          onClick={() =>
                            void handleDownload(
                              `${offer.id}:target`,
                              offer.targetTrack!.audio_url,
                              offer.targetTrack!.title,
                            )
                          }
                          className="mt-2.5 flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-3 text-xs font-extrabold text-white hover:brightness-110 disabled:opacity-50"
                        >
                          {downloadingKey === `${offer.id}:target` ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Download className="h-3.5 w-3.5" />
                          )}
                          <span>Download Audio</span>
                        </button>
                      </>
                    ) : (
                      <div className="mt-2.5 flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                        {offer.status === 'pending' ? (
                          <>
                            <Clock className="h-3.5 w-3.5 shrink-0 text-[#FFB800]" />
                            <span>Download unlocks when accepted.</span>
                          </>
                        ) : offer.status === 'declined' ? (
                          <>
                            <Lock className="h-3.5 w-3.5 shrink-0 text-[#FF4D5A]" />
                            <span>Offer declined — download locked.</span>
                          </>
                        ) : (
                          <span>Audio file unavailable.</span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {offer.message ? (
                  <p className="mt-3 rounded-xl border border-zinc-200/80 bg-zinc-50/70 px-3 py-2 text-xs text-zinc-700 dark:border-zinc-800 dark:bg-[#090a0f] dark:text-zinc-300">
                    {offer.message}
                  </p>
                ) : null}

                {isIncoming && offer.status === 'pending' ? (
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleRespond(offer, 'accepted')}
                      className="flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-4 text-xs font-extrabold text-white hover:brightness-110 disabled:opacity-50"
                    >
                      {busy ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Check className="h-4 w-4" />
                      )}
                      <span>Accept Trade</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleRespond(offer, 'declined')}
                      className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-4 text-xs font-bold text-zinc-700 hover:border-[#FF4D5A]/45 hover:bg-[#FF4D5A]/10 hover:text-[#FF4D5A] disabled:opacity-50 dark:border-zinc-700 dark:bg-[#090a0f] dark:text-zinc-200"
                    >
                      <X className="h-4 w-4" />
                      <span>Decline</span>
                    </button>
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
