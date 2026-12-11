import {
  ArrowLeft,
  Check,
  Copy,
  Crown,
  ExternalLink,
  Eye,
  Flame,
  Gavel,
  Loader2,
  Lock,
  Pause,
  Play,
  Plus,
  Radio,
  Repeat,
  RotateCcw,
  Settings2,
  Sliders,
  Trash2,
  Trophy,
  UploadCloud,
  Users,
  Volume2,
  Zap,
} from 'lucide-react';
import {AnimatePresence, motion, useReducedMotion} from 'motion/react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type MouseEvent,
} from 'react';
import {usePerformance} from '../../context/PerformanceContext';
import {useToast} from '../../context/ToastContext';
import {formatAudioTime, formatFileSize} from '../../lib/formatters';
import {getDisplayName} from '../../lib/profileDisplay';
import {AUDIO_EXTENSION_REGEX, buildAutoTitleFromFilename} from '../../lib/validation';
import {
  sirenBattleService,
  type SirenTransportEvent,
} from '../../services/sirenBattleService';
import {uploadService} from '../../services/uploadService';
import type {
  AuthProviderType,
  Profile,
  SirenBattleRoomRecord,
  SirenBattleRound,
  SirenBattleStatus,
  SirenBattleVoteRecord,
  SirenDeckSide,
} from '../../types/database';
import {
  ThreeBandIsolator,
  type IsolatorTrackSource,
} from '../audio/ThreeBandIsolator';
import {EqualizerBars} from '../layout/MotionPrimitives';

type ArenaMode = 'practice' | 'rooms';

interface SirenBattlesViewProps {
  userId?: string | null;
  provider?: AuthProviderType | null;
  profile?: Profile | null;
  initialRoomCode?: string;
  onNavigateRoomCode?: (code?: string) => void;
  onBackToFeed?: () => void;
  onOpenSignIn?: (reason?: string) => void;
}

interface DeckAudioGraph {
  ctx: AudioContext;
  source: MediaElementAudioSourceNode;
  highShelf: BiquadFilterNode;
  presencePeak: BiquadFilterNode;
  gainNode: GainNode;
  compressor: DynamicsCompressorNode;
}

interface DeckState {
  url: string | null;
  title: string;
  sizeBytes?: number | null;
  duration: number;
  isPlaying: boolean;
  loop: boolean;
  boostOn: boolean;
  driveGain: number;
  highShelfDb: number;
  presenceDb: number;
  uploading?: boolean;
  uploadProgress?: number | null;
  error: string | null;
}

const INITIAL_DECK: DeckState = {
  url: null,
  title: '',
  sizeBytes: null,
  duration: 0,
  isPlaying: false,
  loop: true,
  boostOn: false,
  driveGain: 1.45,
  highShelfDb: 7.5,
  presenceDb: 3.5,
  uploading: false,
  uploadProgress: null,
  error: null,
};

const BATTLE_ROUNDS: Array<{
  id: SirenBattleRound;
  index: string;
  label: string;
  shortDesc: string;
}> = [
  {
    id: 'clearest',
    index: '01',
    label: 'Clearest Sound',
    shortDesc: 'Clarity, clean midrange & distortion control',
  },
  {
    id: 'best_song',
    index: '02',
    label: 'Best Song',
    shortDesc: 'Vibe, arrangement & overall track selection',
  },
  {
    id: 'best_bass',
    index: '03',
    label: 'Best Bass Song',
    shortDesc: 'Sub weight, punch & low-end impact',
  },
  {
    id: 'drown_out',
    index: '04',
    label: 'Drown-Out Round',
    shortDesc: 'Both decks play together to crown the winner',
  },
];

function isAcceptedAudioFile(file: File): boolean {
  const mime = (file.type ?? '').trim().toLowerCase();
  const name = (file.name ?? '').trim();
  return AUDIO_EXTENSION_REGEX.test(name) || mime.startsWith('audio/');
}

function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

interface SirenDeckCardProps {
  deckId: SirenDeckSide;
  deck: DeckState;
  seatOwnerLabel?: string | null;
  isMySeat?: boolean;
  canClaimSeat?: boolean;
  canReleaseSeat?: boolean;
  canEditTrack?: boolean;
  canSyncTransport?: boolean;
  isWinner?: boolean;
  onClaimSeat?: () => void;
  onReleaseSeat?: () => void;
  onSelectFile: (deckId: SirenDeckSide, file: File) => void;
  onClearFile: (deckId: SirenDeckSide) => void;
  onPlayStateChange: (deckId: SirenDeckSide, playing: boolean) => void;
  onToggleBoost: (deckId: SirenDeckSide) => void;
  onUpdateEq: (
    deckId: SirenDeckSide,
    patch: Partial<Pick<DeckState, 'driveGain' | 'highShelfDb' | 'presenceDb'>>,
  ) => void;
  onToggleLoop: (deckId: SirenDeckSide) => void;
  onDurationChange: (deckId: SirenDeckSide, duration: number) => void;
  onError: (deckId: SirenDeckSide, message: string) => void;
  externalPauseSignal: number;
  remoteCommandSignal?: {seq: number; action: 'play' | 'pause' | 'seek' | 'drown_out'; timeSec?: number};
  onWillPlay: (deckId: SirenDeckSide, currentTimeSec: number) => void;
  onBroadcastPause?: (deckId: SirenDeckSide, currentTimeSec: number) => void;
  onBroadcastSeek?: (deckId: SirenDeckSide, nextTimeSec: number) => void;
}

function SirenDeckCard({
  deckId,
  deck,
  seatOwnerLabel,
  isMySeat = false,
  canClaimSeat = false,
  canReleaseSeat = false,
  canEditTrack = true,
  isWinner = false,
  onClaimSeat,
  onReleaseSeat,
  onSelectFile,
  onClearFile,
  onPlayStateChange,
  onToggleBoost,
  onUpdateEq,
  onToggleLoop,
  onDurationChange,
  onError,
  externalPauseSignal,
  remoteCommandSignal,
  onWillPlay,
  onBroadcastPause,
  onBroadcastSeek,
}: SirenDeckCardProps) {
  const {isLiteMode} = usePerformance();
  const prefersReducedMotion = useReducedMotion();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const graphRef = useRef<DeckAudioGraph | null>(null);
  const sourceAttachedRef = useRef(false);
  const trackBarRef = useRef<HTMLDivElement | null>(null);
  const fillRef = useRef<HTMLDivElement | null>(null);
  const clockRef = useRef<HTMLSpanElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const [eqOpen, setEqOpen] = useState(false);

  const isRemoteHttp = Boolean(deck.url && /^https?:\/\//i.test(deck.url));

  const ensureAudioGraph = useCallback(async (): Promise<DeckAudioGraph | null> => {
    const audioEl = audioRef.current;
    if (!audioEl) return null;

    if (graphRef.current) {
      if (graphRef.current.ctx.state === 'suspended') {
        await graphRef.current.ctx.resume().catch(() => undefined);
      }
      return graphRef.current;
    }

    if (sourceAttachedRef.current) {
      return null;
    }

    const Ctor = getAudioContextCtor();
    if (!Ctor) return null;

    try {
      const ctx = new Ctor();
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => undefined);
      }
      const source = ctx.createMediaElementSource(audioEl);
      sourceAttachedRef.current = true;

      const highShelf = ctx.createBiquadFilter();
      highShelf.type = 'highshelf';
      highShelf.frequency.value = 2400;
      highShelf.gain.value = deck.boostOn ? deck.highShelfDb : 0;

      const presencePeak = ctx.createBiquadFilter();
      presencePeak.type = 'peaking';
      presencePeak.frequency.value = 4200;
      presencePeak.Q.value = 1.1;
      presencePeak.gain.value = deck.boostOn ? deck.presenceDb : 0;

      const gainNode = ctx.createGain();
      gainNode.gain.value = deck.boostOn ? deck.driveGain : 1.0;

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 6;
      compressor.ratio.value = 8;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.12;

      source
        .connect(highShelf)
        .connect(presencePeak)
        .connect(gainNode)
        .connect(compressor)
        .connect(ctx.destination);

      const graph: DeckAudioGraph = {
        ctx,
        source,
        highShelf,
        presencePeak,
        gainNode,
        compressor,
      };
      graphRef.current = graph;
      return graph;
    } catch {
      return null;
    }
  }, [deck.boostOn, deck.driveGain, deck.highShelfDb, deck.presenceDb]);

  useEffect(() => {
    const graph = graphRef.current;
    if (!graph) return;
    const now = graph.ctx.currentTime;
    graph.highShelf.gain.setTargetAtTime(deck.boostOn ? deck.highShelfDb : 0, now, 0.02);
    graph.presencePeak.gain.setTargetAtTime(deck.boostOn ? deck.presenceDb : 0, now, 0.02);
    graph.gainNode.gain.setTargetAtTime(deck.boostOn ? deck.driveGain : 1.0, now, 0.02);
  }, [deck.boostOn, deck.driveGain, deck.highShelfDb, deck.presenceDb]);

  useEffect(() => {
    if (externalPauseSignal === 0) return;
    const audioEl = audioRef.current;
    if (audioEl && !audioEl.paused) {
      audioEl.pause();
    }
  }, [externalPauseSignal]);

  useEffect(() => {
    if (!remoteCommandSignal || remoteCommandSignal.seq === 0) return;
    const audioEl = audioRef.current;
    if (!audioEl || !deck.url) return;

    if (typeof remoteCommandSignal.timeSec === 'number' && Number.isFinite(remoteCommandSignal.timeSec)) {
      audioEl.currentTime = Math.max(0, remoteCommandSignal.timeSec);
    }
    if (remoteCommandSignal.action === 'pause') {
      if (!audioEl.paused) audioEl.pause();
    } else if (
      remoteCommandSignal.action === 'play' ||
      remoteCommandSignal.action === 'drown_out'
    ) {
      void ensureAudioGraph().then(() => audioEl.play().catch(() => undefined));
    }
  }, [remoteCommandSignal, deck.url, ensureAudioGraph]);

  useEffect(() => {
    const updateDomProgress = (timeSec: number, durSec: number) => {
      const pct = durSec > 0 ? Math.min(100, Math.max(0, (timeSec / durSec) * 100)) : 0;
      if (fillRef.current) {
        fillRef.current.style.width = `${pct}%`;
      }
      if (clockRef.current) {
        clockRef.current.textContent = `${formatAudioTime(timeSec)} / ${formatAudioTime(durSec)}`;
      }
    };

    if (!deck.isPlaying || isLiteMode) {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      const audioEl = audioRef.current;
      updateDomProgress(audioEl?.currentTime ?? 0, deck.duration);
      return;
    }

    let cancelled = false;
    const tick = () => {
      if (cancelled) return;
      const audioEl = audioRef.current;
      if (audioEl) {
        const dur =
          Number.isFinite(audioEl.duration) && audioEl.duration > 0
            ? audioEl.duration
            : deck.duration;
        updateDomProgress(audioEl.currentTime, dur);
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [deck.isPlaying, deck.duration, isLiteMode]);

  useEffect(() => {
    return () => {
      const g = graphRef.current;
      graphRef.current = null;
      if (g) {
        try {
          g.source.disconnect();
          g.highShelf.disconnect();
          g.presencePeak.disconnect();
          g.gainNode.disconnect();
          g.compressor.disconnect();
          void g.ctx.close();
        } catch {
          // Ignore close errors
        }
      }
    };
  }, []);

  const handleTogglePlay = async () => {
    const audioEl = audioRef.current;
    if (!audioEl || !deck.url) return;

    if (!audioEl.paused) {
      audioEl.pause();
      onBroadcastPause?.(deckId, audioEl.currentTime);
      return;
    }

    onWillPlay(deckId, audioEl.currentTime);
    await ensureAudioGraph();
    try {
      await audioEl.play();
    } catch {
      onError(deckId, 'Tap Play again to start audio playback.');
    }
  };

  const handleRestart = async () => {
    const audioEl = audioRef.current;
    if (!audioEl || !deck.url) return;
    audioEl.currentTime = 0;
    if (fillRef.current) fillRef.current.style.width = '0%';
    if (clockRef.current) {
      clockRef.current.textContent = `0:00 / ${formatAudioTime(deck.duration)}`;
    }
    if (audioEl.paused) {
      onWillPlay(deckId, 0);
      await ensureAudioGraph();
      await audioEl.play().catch(() => undefined);
    } else {
      onBroadcastSeek?.(deckId, 0);
    }
  };

  const handleScrub = (e: MouseEvent<HTMLDivElement>) => {
    const audioEl = audioRef.current;
    const bar = trackBarRef.current;
    if (!audioEl || !bar || !deck.duration) return;
    const rect = bar.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const nextTime = ratio * deck.duration;
    audioEl.currentTime = nextTime;
    if (fillRef.current) fillRef.current.style.width = `${ratio * 100}%`;
    if (clockRef.current) {
      clockRef.current.textContent = `${formatAudioTime(nextTime)} / ${formatAudioTime(deck.duration)}`;
    }
    onBroadcastSeek?.(deckId, nextTime);
  };

  const handleFileInput = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    onSelectFile(deckId, file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  return (
    <div
      className={`relative flex flex-col justify-between overflow-hidden rounded-2xl border bg-white p-4 transition-colors sm:p-5 dark:bg-[#0b0b0f] ${
        isWinner
          ? 'border-[var(--aftloz-accent)]'
          : deck.isPlaying
            ? 'border-[var(--aftloz-accent-border)]'
            : 'border-zinc-200/80 dark:border-white/[0.08]'
      }`}
    >
      {isWinner ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-[var(--aftloz-accent)]"
        />
      ) : null}

      <div>
        {/* Deck Header & Custom 2-Position Boost Switch */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-zinc-200/70 pb-3.5 dark:border-white/[0.07]">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border font-mono text-xs font-extrabold ${
                deck.isPlaying || isWinner
                  ? 'aftloz-accent-bg border-transparent'
                  : 'border-zinc-200/80 bg-zinc-50 text-zinc-700 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-200'
              }`}
            >
              {isWinner ? <Trophy className="h-4 w-4" /> : deckId}
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="font-display text-sm font-extrabold text-zinc-900 dark:text-white">
                  Deck {deckId}
                </h3>
                {deck.isPlaying ? <EqualizerBars playing /> : null}
                {isWinner ? (
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--aftloz-accent)]">
                    Winner
                  </span>
                ) : null}
              </div>
              <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                {seatOwnerLabel
                  ? `${seatOwnerLabel}${isMySeat ? ' (You)' : ''}`
                  : deck.boostOn
                    ? `Siren Boost (+${deck.highShelfDb.toFixed(1)} dB)`
                    : 'Flat reference bypass'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {canClaimSeat && onClaimSeat ? (
              <button
                type="button"
                onClick={onClaimSeat}
                className="aftloz-accent-soft inline-flex min-h-[34px] items-center rounded-xl border px-3 text-[11px] font-bold transition-colors hover:brightness-110"
              >
                Claim Deck {deckId}
              </button>
            ) : canReleaseSeat && onReleaseSeat ? (
              <button
                type="button"
                onClick={onReleaseSeat}
                className="inline-flex min-h-[34px] items-center rounded-xl border border-zinc-200/80 px-2.5 text-[11px] font-semibold text-zinc-500 hover:text-zinc-900 dark:border-white/[0.08] dark:text-zinc-400 dark:hover:text-white"
              >
                Step Off
              </button>
            ) : null}

            {/* 2-Position Tactile Studio Rocker Switch */}
            <button
              type="button"
              role="switch"
              aria-checked={deck.boostOn}
              aria-label={`Toggle Deck ${deckId} Siren Boost`}
              onClick={() => {
                if (graphRef.current?.ctx.state === 'suspended') {
                  void graphRef.current.ctx.resume().catch(() => undefined);
                }
                onToggleBoost(deckId);
              }}
              className={`inline-flex min-h-[36px] items-center gap-2 rounded-xl border px-2.5 py-1 text-xs font-bold transition-colors ${
                deck.boostOn
                  ? 'aftloz-accent-soft'
                  : 'border-zinc-200/80 bg-zinc-50 text-zinc-600 hover:border-zinc-300 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-300'
              }`}
            >
              <Zap
                className={`h-3.5 w-3.5 ${
                  deck.boostOn ? 'aftloz-accent-text' : 'text-zinc-400'
                }`}
                aria-hidden="true"
              />
              <span className="font-mono text-[10px] uppercase tracking-wider">
                {deck.boostOn ? 'ON' : 'OFF'}
              </span>
              <span
                aria-hidden="true"
                className={`relative flex h-4 w-7 items-center rounded-full border p-0.5 transition-colors ${
                  deck.boostOn
                    ? 'border-[var(--aftloz-accent)] bg-[var(--aftloz-accent)]'
                    : 'border-zinc-300 bg-zinc-200 dark:border-white/[0.14] dark:bg-white/[0.08]'
                }`}
              >
                <motion.span
                  layout
                  transition={
                    prefersReducedMotion
                      ? {duration: 0}
                      : {type: 'spring', stiffness: 520, damping: 32}
                  }
                  className={`h-2.5 w-2.5 rounded-full ${
                    deck.boostOn
                      ? 'ml-auto bg-[var(--aftloz-accent-contrast)]'
                      : 'bg-white dark:bg-zinc-300'
                  }`}
                />
              </span>
            </button>
          </div>
        </div>

        {/* Hidden Audio Element + File Input */}
        <input
          ref={fileInputRef}
          id={`siren-deck-file-${deckId}`}
          type="file"
          accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac,.opus"
          onChange={handleFileInput}
          className="sr-only"
        />

        <audio
          ref={audioRef}
          src={deck.url ?? undefined}
          crossOrigin={isRemoteHttp ? 'anonymous' : undefined}
          loop={deck.loop}
          preload="none"
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) {
              onDurationChange(deckId, d);
            }
          }}
          onTimeUpdate={(e) => {
            if (!isLiteMode) return;
            const audioEl = e.currentTarget;
            const dur =
              Number.isFinite(audioEl.duration) && audioEl.duration > 0
                ? audioEl.duration
                : deck.duration;
            const pct = dur > 0 ? Math.min(100, Math.max(0, (audioEl.currentTime / dur) * 100)) : 0;
            if (fillRef.current) fillRef.current.style.width = `${pct}%`;
            if (clockRef.current) {
              clockRef.current.textContent = `${formatAudioTime(audioEl.currentTime)} / ${formatAudioTime(dur)}`;
            }
          }}
          onPlay={() => onPlayStateChange(deckId, true)}
          onPause={() => onPlayStateChange(deckId, false)}
          onEnded={() => onPlayStateChange(deckId, false)}
          onError={() => {
            if (deck.url) {
              onError(deckId, 'Audio format could not be decoded in this browser.');
            }
          }}
          className="hidden"
        />

        {/* Loaded Track Row or Upload Drop Slot */}
        {deck.uploading ? (
          <div className="mt-4 flex min-h-[112px] flex-col items-center justify-center gap-2 rounded-xl border border-[var(--aftloz-accent-border)] bg-[var(--aftloz-accent-soft)] p-4 text-center">
            <Loader2 className="aftloz-accent-text h-5 w-5 animate-spin" />
            <p className="text-xs font-bold text-zinc-900 dark:text-white">
              Uploading audio to Deck {deckId}
              {typeof deck.uploadProgress === 'number' ? ` (${deck.uploadProgress}%)` : '...'}
            </p>
          </div>
        ) : !deck.url ? (
          canEditTrack ? (
            <label
              htmlFor={`siren-deck-file-${deckId}`}
              className="mt-4 flex min-h-[112px] cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-zinc-300 bg-zinc-50/70 p-4 text-center transition-colors hover:border-[var(--aftloz-accent)] dark:border-white/[0.12] dark:bg-[var(--aftloz-bg)]"
            >
              <UploadCloud className="aftloz-accent-text h-5 w-5" aria-hidden="true" />
              <div>
                <p className="text-xs font-bold text-zinc-900 dark:text-white">
                  Load Audio onto Deck {deckId}
                </p>
                <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                  MP3, WAV, M4A, AAC, OGG, FLAC
                </p>
              </div>
            </label>
          ) : (
            <div className="mt-4 flex min-h-[112px] flex-col items-center justify-center gap-1 rounded-xl border border-zinc-200/70 bg-zinc-50/50 p-4 text-center dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)]">
              <Volume2 className="h-5 w-5 text-zinc-400" aria-hidden="true" />
              <p className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                Waiting for Deck {deckId} track...
              </p>
            </div>
          )
        ) : (
          <div className="mt-4 space-y-3">
            <div className="flex items-center justify-between gap-2.5 rounded-xl border border-zinc-200/80 bg-zinc-50/75 px-3 py-2 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)]">
              <div className="flex min-w-0 items-center gap-2.5">
                <Volume2 className="aftloz-accent-text h-4 w-4 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-zinc-900 dark:text-white">
                    {deck.title}
                  </p>
                  {deck.sizeBytes ? (
                    <p className="font-mono text-[10px] text-zinc-500 dark:text-zinc-400">
                      {formatFileSize(deck.sizeBytes)}
                    </p>
                  ) : null}
                </div>
              </div>

              {canEditTrack ? (
                <div className="flex shrink-0 items-center gap-1">
                  <label
                    htmlFor={`siren-deck-file-${deckId}`}
                    className="inline-flex min-h-[30px] cursor-pointer items-center rounded-lg border border-zinc-200/80 bg-white px-2.5 text-[11px] font-semibold text-zinc-700 hover:border-zinc-300 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)] dark:text-zinc-200"
                  >
                    Switch
                  </label>
                  <button
                    type="button"
                    onClick={() => onClearFile(deckId)}
                    aria-label={`Remove audio from Deck ${deckId}`}
                    className="flex min-h-[30px] min-w-[30px] items-center justify-center rounded-lg text-zinc-400 hover:bg-rose-500/12 hover:text-rose-500"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : null}
            </div>

            {deck.error ? (
              <p className="text-xs font-medium text-rose-500">{deck.error}</p>
            ) : null}

            {/* Interactive Scrub Timeline + 60fps Clock */}
            <div className="space-y-1.5">
              <div
                ref={trackBarRef}
                onClick={handleScrub}
                role="slider"
                aria-label={`Deck ${deckId} playback position`}
                aria-valuemin={0}
                aria-valuemax={Math.round(deck.duration)}
                aria-valuenow={0}
                tabIndex={0}
                className="group relative h-2.5 w-full cursor-pointer overflow-hidden rounded-full bg-zinc-200 dark:bg-white/[0.08]"
              >
                <div
                  ref={fillRef}
                  className={`h-full w-0 rounded-full bg-[var(--aftloz-accent)] ${
                    isLiteMode ? 'transition-[width] duration-150 ease-linear' : 'transition-none'
                  }`}
                />
              </div>

              <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
                <span ref={clockRef} className="font-mono font-semibold tabular-nums">
                  0:00 / {formatAudioTime(deck.duration)}
                </span>
                <button
                  type="button"
                  onClick={() => setEqOpen((prev) => !prev)}
                  className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white"
                >
                  <Sliders className="h-3 w-3" />
                  <span>{eqOpen ? 'Hide EQ' : 'EQ & Blast'}</span>
                </button>
              </div>
            </div>

            {/* Real-time Web Audio EQ & Level Sliders */}
            <AnimatePresence>
              {eqOpen ? (
                <motion.div
                  initial={prefersReducedMotion ? false : {opacity: 0, y: -4}}
                  animate={{opacity: 1, y: 0}}
                  exit={prefersReducedMotion ? undefined : {opacity: 0, y: -4}}
                  transition={{duration: 0.16}}
                  className="grid gap-2.5 rounded-xl border border-zinc-200/75 bg-zinc-50/75 p-3 sm:grid-cols-3 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)]"
                >
                  <label className="space-y-1 text-[10px]">
                    <div className="flex justify-between font-mono text-zinc-500 dark:text-zinc-400">
                      <span>Blast Gain</span>
                      <span className="tabular-nums text-zinc-900 dark:text-zinc-200">
                        {deck.driveGain.toFixed(2)}x
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.8}
                      max={2.2}
                      step={0.05}
                      value={deck.driveGain}
                      onChange={(e) =>
                        onUpdateEq(deckId, {driveGain: Number(e.target.value)})
                      }
                      className="aftloz-scrub w-full"
                    />
                  </label>

                  <label className="space-y-1 text-[10px]">
                    <div className="flex justify-between font-mono text-zinc-500 dark:text-zinc-400">
                      <span>High EQ</span>
                      <span className="tabular-nums text-zinc-900 dark:text-zinc-200">
                        +{deck.highShelfDb.toFixed(1)} dB
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={12}
                      step={0.5}
                      value={deck.highShelfDb}
                      onChange={(e) =>
                        onUpdateEq(deckId, {highShelfDb: Number(e.target.value)})
                      }
                      className="aftloz-scrub w-full"
                    />
                  </label>

                  <label className="space-y-1 text-[10px]">
                    <div className="flex justify-between font-mono text-zinc-500 dark:text-zinc-400">
                      <span>Presence</span>
                      <span className="tabular-nums text-zinc-900 dark:text-zinc-200">
                        +{deck.presenceDb.toFixed(1)} dB
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={8}
                      step={0.5}
                      value={deck.presenceDb}
                      onChange={(e) =>
                        onUpdateEq(deckId, {presenceDb: Number(e.target.value)})
                      }
                      className="aftloz-scrub w-full"
                    />
                  </label>
                </motion.div>
              ) : null}
            </AnimatePresence>

            {/* Transport Controls */}
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleTogglePlay()}
                  className="aftloz-accent-bg inline-flex min-h-[40px] items-center gap-2 rounded-xl px-4 text-xs font-extrabold transition-all hover:brightness-110"
                >
                  {deck.isPlaying ? (
                    <Pause className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  ) : (
                    <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  )}
                  <span>{deck.isPlaying ? 'Pause' : 'Play'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleRestart()}
                  aria-label={`Restart Deck ${deckId}`}
                  title="Restart from 0:00"
                  className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-zinc-200/80 bg-zinc-50 text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-300 dark:hover:bg-white/[0.06] dark:hover:text-white"
                >
                  <RotateCcw className="h-4 w-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => onToggleLoop(deckId)}
                aria-pressed={deck.loop}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                  deck.loop
                    ? 'aftloz-accent-soft'
                    : 'border-zinc-200/80 bg-zinc-50 text-zinc-500 hover:text-zinc-900 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-400'
                }`}
              >
                <Repeat className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Loop</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function SirenBattlesView({
  userId = null,
  provider = null,
  profile = null,
  initialRoomCode,
  onNavigateRoomCode,
  onBackToFeed,
  onOpenSignIn,
}: SirenBattlesViewProps) {
  const prefersReducedMotion = useReducedMotion();
  const {isLiteMode} = usePerformance();
  const {showError, showSuccess} = useToast();

  const isOwner = profile?.is_owner === true;
  const [ownerPreviewUnlocked, setOwnerPreviewUnlocked] = useState(false);

  const [arenaMode, setArenaMode] = useState<ArenaMode>(
    initialRoomCode ? 'rooms' : 'practice',
  );

  // Shared Dual Deck DSP + playback state
  const [deckA, setDeckA] = useState<DeckState>(INITIAL_DECK);
  const [deckB, setDeckB] = useState<DeckState>(INITIAL_DECK);
  const [soloAB, setSoloAB] = useState(true);
  const [pauseSignalA, setPauseSignalA] = useState(0);
  const [pauseSignalB, setPauseSignalB] = useState(0);
  const [remoteCmdA, setRemoteCmdA] = useState<{
    seq: number;
    action: 'play' | 'pause' | 'seek' | 'drown_out';
    timeSec?: number;
  }>({seq: 0, action: 'pause'});
  const [remoteCmdB, setRemoteCmdB] = useState<{
    seq: number;
    action: 'play' | 'pause' | 'seek' | 'drown_out';
    timeSec?: number;
  }>({seq: 0, action: 'pause'});

  // Live Battle Rooms Lobby + Room state
  const [rooms, setRooms] = useState<SirenBattleRoomRecord[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [activeRoom, setActiveRoom] = useState<SirenBattleRoomRecord | null>(null);
  const [roomVotes, setRoomVotes] = useState<SirenBattleVoteRecord[]>([]);
  const [roomPresenceCount, setRoomPresenceCount] = useState(1);
  const [rulesPanelOpen, setRulesPanelOpen] = useState(false);
  const [roomIsolatorOpen, setRoomIsolatorOpen] = useState(false);
  const [deletingRoomId, setDeletingRoomId] = useState<string | null>(null);

  // Create / Join controls
  const [createTitle, setCreateTitle] = useState('');
  const [createRequireReferee, setCreateRequireReferee] = useState(false);
  const [createVotingEnabled, setCreateVotingEnabled] = useState(true);
  const [createAllowAudience, setCreateAllowAudience] = useState(true);
  const [createStructuredRounds, setCreateStructuredRounds] = useState(true);
  const [createClaimDeckA, setCreateClaimDeckA] = useState(true);
  const [creatingRoom, setCreatingRoom] = useState(false);

  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [joiningCode, setJoiningCode] = useState(false);

  const objectUrlsRef = useRef<{A: string | null; B: string | null}>({
    A: null,
    B: null,
  });
  const roomChannelRef = useRef<ReturnType<typeof sirenBattleService.subscribeToRoom> | null>(
    null,
  );
  const participantKeyRef = useRef(
    userId && provider
      ? `${provider}:${userId}`
      : `guest-${Math.random().toString(36).slice(2, 10)}`,
  );

  const myDisplayName = useMemo(
    () => (profile ? getDisplayName(profile, '@member') : 'Member'),
    [profile],
  );

  useEffect(() => {
    const urls = objectUrlsRef.current;
    return () => {
      if (urls.A) URL.revokeObjectURL(urls.A);
      if (urls.B) URL.revokeObjectURL(urls.B);
    };
  }, []);

  const loadRoomsLobby = useCallback(async () => {
    setLoadingRooms(true);
    try {
      const list = await sirenBattleService.listRooms();
      setRooms(list);
    } catch {
      // Non-fatal
    } finally {
      setLoadingRooms(false);
    }
  }, []);

  useEffect(() => {
    if (!isOwner || !ownerPreviewUnlocked || arenaMode !== 'rooms') return;
    void loadRoomsLobby();
    const unsub = sirenBattleService.subscribeToRoomsLobby(() => {
      void loadRoomsLobby();
    });
    return unsub;
  }, [isOwner, ownerPreviewUnlocked, arenaMode, loadRoomsLobby]);

  const enterRoomRecord = useCallback(
    async (room: SirenBattleRoomRecord) => {
      const isParticipant =
        Boolean(userId && provider) &&
        ((room.host_id === userId && room.host_provider === provider) ||
          (room.player_a_id === userId && room.player_a_provider === provider) ||
          (room.player_b_id === userId && room.player_b_provider === provider) ||
          (room.referee_id === userId && room.referee_provider === provider));

      if (!room.allow_audience && !isParticipant && room.player_b_id !== null) {
        showError('Audience disabled', 'This room is locked to active battlers only.');
        return;
      }

      setArenaMode('rooms');
      setActiveRoom(room);
      setRulesPanelOpen(false);
      setRoomIsolatorOpen(false);
      onNavigateRoomCode?.(room.room_code);

      const votes = await sirenBattleService.fetchVotes(room.id).catch(() => []);
      setRoomVotes(votes);
    },
    [userId, provider, onNavigateRoomCode, showError],
  );

  // Sync room track URLs cleanly into Deck A / Deck B when in a Live Room
  useEffect(() => {
    if (!isOwner || !ownerPreviewUnlocked || arenaMode !== 'rooms' || !activeRoom) return;
    setDeckA((prev) => ({
      ...prev,
      url: activeRoom.player_a_track_url ?? null,
      title: activeRoom.player_a_track_title ?? (activeRoom.player_a_track_url ? 'Deck A Siren' : ''),
      sizeBytes: null,
      error: null,
    }));
    setDeckB((prev) => ({
      ...prev,
      url: activeRoom.player_b_track_url ?? null,
      title: activeRoom.player_b_track_title ?? (activeRoom.player_b_track_url ? 'Deck B Siren' : ''),
      sizeBytes: null,
      error: null,
    }));
  }, [isOwner, ownerPreviewUnlocked, arenaMode, activeRoom]);

  // Auto-open room if URL contained /sirens/CODE (Owner Preview only)
  useEffect(() => {
    if (!isOwner || !ownerPreviewUnlocked || !initialRoomCode) return;
    let cancelled = false;
    void sirenBattleService
      .fetchRoomByCode(initialRoomCode)
      .then((found) => {
        if (!cancelled && found) {
          void enterRoomRecord(found);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [isOwner, ownerPreviewUnlocked, initialRoomCode, enterRoomRecord]);

  // Realtime room sync (DB changes + transport sync + spectator presence)
  useEffect(() => {
    if (!isOwner || !ownerPreviewUnlocked || arenaMode !== 'rooms' || !activeRoom?.id) {
      roomChannelRef.current?.destroy();
      roomChannelRef.current = null;
      return;
    }

    const roomId = activeRoom.id;
    const handleTransportEvent = (evt: SirenTransportEvent) => {
      if (evt.action === 'drown_out') {
        setSoloAB(false);
        setRemoteCmdA((c) => ({seq: c.seq + 1, action: 'drown_out', timeSec: 0}));
        setRemoteCmdB((c) => ({seq: c.seq + 1, action: 'drown_out', timeSec: 0}));
        return;
      }
      if (evt.action === 'boost' && typeof evt.boostOn === 'boolean') {
        if (evt.side === 'A') {
          setDeckA((prev) => ({...prev, boostOn: evt.boostOn ?? prev.boostOn}));
        } else if (evt.side === 'B') {
          setDeckB((prev) => ({...prev, boostOn: evt.boostOn ?? prev.boostOn}));
        }
        return;
      }
      if (evt.side === 'A') {
        setRemoteCmdA((c) => ({seq: c.seq + 1, action: evt.action as 'play' | 'pause' | 'seek', timeSec: evt.timeSec}));
      } else if (evt.side === 'B') {
        setRemoteCmdB((c) => ({seq: c.seq + 1, action: evt.action as 'play' | 'pause' | 'seek', timeSec: evt.timeSec}));
      }
    };

    const sub = sirenBattleService.subscribeToRoom(roomId, participantKeyRef.current, {
      onRoomUpdated: () => {
        void sirenBattleService.fetchRoomById(roomId).then((fresh) => {
          if (fresh) {
            setActiveRoom(fresh);
          } else {
            setActiveRoom(null);
            onNavigateRoomCode?.(undefined);
            showSuccess('Battle room ended', 'Host closed the room.');
          }
        });
      },
      onVotesUpdated: () => {
        void sirenBattleService.fetchVotes(roomId).then(setRoomVotes);
      },
      onTransportEvent: handleTransportEvent,
      onPresenceCountChange: setRoomPresenceCount,
    });

    roomChannelRef.current = sub;
    return () => {
      sub.destroy();
      if (roomChannelRef.current === sub) roomChannelRef.current = null;
    };
  }, [isOwner, ownerPreviewUnlocked, arenaMode, activeRoom?.id, onNavigateRoomCode, showSuccess]);

  const handleSelectFile = useCallback(
    async (deckId: SirenDeckSide, file: File) => {
      if (!isAcceptedAudioFile(file)) {
        showError('Unsupported audio file', 'Choose an MP3, WAV, M4A, AAC, OGG, FLAC, or OPUS file.');
        return;
      }

      // In Live Room mode: upload directly to Cloudinary so opponent + audience hear it in real time
      if (arenaMode === 'rooms' && activeRoom) {
        if (!userId || !provider) {
          onOpenSignIn?.('Sign in to upload audio into a live battle room.');
          return;
        }
        const setDeck = deckId === 'A' ? setDeckA : setDeckB;
        setDeck((prev) => ({...prev, uploading: true, uploadProgress: 0, error: null}));
        try {
          await uploadService.verifyFileReadable(file);
          await uploadService.ensureFreshAuthToken();
          const signed = await uploadService.fetchSignedUploadPayload();
          const uploaded = await uploadService.uploadAudioToCloudinary(file, signed, (pct) => {
            setDeck((prev) => ({...prev, uploadProgress: pct}));
          });
          const title = buildAutoTitleFromFilename(file.name) || `Deck ${deckId} Track`;
          const patch =
            deckId === 'A'
              ? {player_a_track_url: uploaded.secure_url, player_a_track_title: title}
              : {player_b_track_url: uploaded.secure_url, player_b_track_title: title};
          const updated = await sirenBattleService.updateRoom(activeRoom.id, patch);
          setActiveRoom(updated);
          setDeck((prev) => ({
            ...prev,
            url: uploaded.secure_url,
            title,
            sizeBytes: file.size,
            uploading: false,
            uploadProgress: null,
            error: null,
          }));
          showSuccess(`Deck ${deckId} loaded`, title);
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Could not upload audio.';
          setDeck((prev) => ({...prev, uploading: false, uploadProgress: null, error: msg}));
          showError('Upload failed', msg);
        }
        return;
      }

      // Solo Practice Mode: instant local ObjectURL playback (zero upload wait!)
      const prevUrl = objectUrlsRef.current[deckId];
      if (prevUrl) URL.revokeObjectURL(prevUrl);
      const nextUrl = URL.createObjectURL(file);
      objectUrlsRef.current[deckId] = nextUrl;

      const updater = (prev: DeckState): DeckState => ({
        ...prev,
        url: nextUrl,
        title: file.name.replace(/\.[^/.]+$/, '') || `Deck ${deckId} Siren`,
        sizeBytes: file.size,
        duration: 0,
        isPlaying: false,
        error: null,
      });

      if (deckId === 'A') setDeckA(updater);
      else setDeckB(updater);
    },
    [arenaMode, activeRoom, userId, provider, onOpenSignIn, showError, showSuccess],
  );

  const handleClearFile = useCallback(
    async (deckId: SirenDeckSide) => {
      if (arenaMode === 'rooms' && activeRoom) {
        try {
          const patch =
            deckId === 'A'
              ? {player_a_track_url: null, player_a_track_title: null}
              : {player_b_track_url: null, player_b_track_title: null};
          const updated = await sirenBattleService.updateRoom(activeRoom.id, patch);
          setActiveRoom(updated);
        } catch (err) {
          showError('Could not clear deck', err);
          return;
        }
      }

      const prevUrl = objectUrlsRef.current[deckId];
      if (prevUrl) {
        URL.revokeObjectURL(prevUrl);
        objectUrlsRef.current[deckId] = null;
      }

      const resetFn = (prev: DeckState): DeckState => ({
        ...INITIAL_DECK,
        boostOn: prev.boostOn,
        driveGain: prev.driveGain,
        highShelfDb: prev.highShelfDb,
        presenceDb: prev.presenceDb,
        loop: prev.loop,
      });
      if (deckId === 'A') setDeckA(resetFn);
      else setDeckB(resetFn);
    },
    [arenaMode, activeRoom, showError],
  );

  const handlePlayStateChange = useCallback((deckId: SirenDeckSide, playing: boolean) => {
    if (deckId === 'A') {
      setDeckA((prev) => (prev.isPlaying === playing ? prev : {...prev, isPlaying: playing}));
    } else {
      setDeckB((prev) => (prev.isPlaying === playing ? prev : {...prev, isPlaying: playing}));
    }
  }, []);

  const handleToggleBoost = useCallback(
    (deckId: SirenDeckSide) => {
      const nextBoost = deckId === 'A' ? !deckA.boostOn : !deckB.boostOn;
      if (deckId === 'A') setDeckA((prev) => ({...prev, boostOn: nextBoost}));
      else setDeckB((prev) => ({...prev, boostOn: nextBoost}));
      if (arenaMode === 'rooms' && activeRoom) {
        roomChannelRef.current?.sendTransport({
          action: 'boost',
          side: deckId,
          boostOn: nextBoost,
        });
      }
    },
    [arenaMode, activeRoom, deckA.boostOn, deckB.boostOn],
  );

  const handleUpdateEq = useCallback(
    (
      deckId: SirenDeckSide,
      patch: Partial<Pick<DeckState, 'driveGain' | 'highShelfDb' | 'presenceDb'>>,
    ) => {
      if (deckId === 'A') setDeckA((prev) => ({...prev, ...patch}));
      else setDeckB((prev) => ({...prev, ...patch}));
    },
    [],
  );

  const handleToggleLoop = useCallback((deckId: SirenDeckSide) => {
    if (deckId === 'A') setDeckA((prev) => ({...prev, loop: !prev.loop}));
    else setDeckB((prev) => ({...prev, loop: !prev.loop}));
  }, []);

  const handleDurationChange = useCallback((deckId: SirenDeckSide, duration: number) => {
    if (deckId === 'A') setDeckA((prev) => ({...prev, duration}));
    else setDeckB((prev) => ({...prev, duration}));
  }, []);

  const handleDeckError = useCallback((deckId: SirenDeckSide, message: string) => {
    if (deckId === 'A') setDeckA((prev) => ({...prev, error: message, isPlaying: false}));
    else setDeckB((prev) => ({...prev, error: message, isPlaying: false}));
  }, []);

  const handleWillPlay = useCallback(
    (deckId: SirenDeckSide, timeSec: number) => {
      if (soloAB) {
        if (deckId === 'A') setPauseSignalB((c) => c + 1);
        else setPauseSignalA((c) => c + 1);
      }
      if (arenaMode === 'rooms' && activeRoom) {
        roomChannelRef.current?.sendTransport({
          action: 'play',
          side: deckId,
          timeSec,
        });
      }
    },
    [soloAB, arenaMode, activeRoom],
  );

  const handleBroadcastPause = useCallback(
    (deckId: SirenDeckSide, timeSec: number) => {
      if (arenaMode === 'rooms' && activeRoom) {
        roomChannelRef.current?.sendTransport({
          action: 'pause',
          side: deckId,
          timeSec,
        });
      }
    },
    [arenaMode, activeRoom],
  );

  const handleBroadcastSeek = useCallback(
    (deckId: SirenDeckSide, timeSec: number) => {
      if (arenaMode === 'rooms' && activeRoom) {
        roomChannelRef.current?.sendTransport({
          action: 'seek',
          side: deckId,
          timeSec,
        });
      }
    },
    [arenaMode, activeRoom],
  );

  const handleDrownOutBlastBoth = useCallback(() => {
    setSoloAB(false);
    setRemoteCmdA((c) => ({seq: c.seq + 1, action: 'drown_out', timeSec: 0}));
    setRemoteCmdB((c) => ({seq: c.seq + 1, action: 'drown_out', timeSec: 0}));
    if (arenaMode === 'rooms' && activeRoom) {
      roomChannelRef.current?.sendTransport({action: 'drown_out'});
    }
  }, [arenaMode, activeRoom]);

  // Room Creation & Joining handlers
  const handleCreateRoom = async (e: FormEvent) => {
    e.preventDefault();
    if (!userId || !provider) {
      onOpenSignIn?.('Sign in with Discord or Google to create a live Siren Battle room.');
      return;
    }
    if (creatingRoom) return;
    setCreatingRoom(true);
    try {
      const created = await sirenBattleService.createRoom({
        hostId: userId,
        hostProvider: provider,
        hostName: myDisplayName,
        title: createTitle || 'Siren Battle Arena',
        requireReferee: createRequireReferee,
        votingEnabled: createVotingEnabled,
        allowAudience: createAllowAudience,
        structuredRounds: createStructuredRounds,
        claimDeckA: createClaimDeckA,
      });
      setCreateTitle('');
      await enterRoomRecord(created);
      showSuccess('Battle room created', `Code: ${created.room_code}`);
    } catch (err) {
      showError('Could not create room', err);
    } finally {
      setCreatingRoom(false);
    }
  };

  const handleJoinByCode = async (e: FormEvent) => {
    e.preventDefault();
    const code = joinCodeInput.trim().toUpperCase();
    if (!code || joiningCode) return;
    setJoiningCode(true);
    try {
      const found = await sirenBattleService.fetchRoomByCode(code);
      if (!found) {
        showError('Room not found', `No active battle room matches code "${code}".`);
        return;
      }
      setJoinCodeInput('');
      await enterRoomRecord(found);
    } catch (err) {
      showError('Could not join room', err);
    } finally {
      setJoiningCode(false);
    }
  };

  const handleUpdateRoomPatch = async (
    patch: Parameters<typeof sirenBattleService.updateRoom>[1],
  ) => {
    if (!activeRoom) return;
    try {
      const updated = await sirenBattleService.updateRoom(activeRoom.id, patch);
      setActiveRoom(updated);
    } catch (err) {
      showError('Could not update room', err);
    }
  };

  const handleClaimSeat = async (seat: 'A' | 'B' | 'referee') => {
    if (!activeRoom) return;
    if (!userId || !provider) {
      onOpenSignIn?.('Sign in to take a seat in this battle room.');
      return;
    }
    const patch =
      seat === 'A'
        ? {player_a_id: userId, player_a_provider: provider, player_a_name: myDisplayName}
        : seat === 'B'
          ? {player_b_id: userId, player_b_provider: provider, player_b_name: myDisplayName}
          : {referee_id: userId, referee_provider: provider, referee_name: myDisplayName};
    await handleUpdateRoomPatch(patch);
  };

  const handleReleaseSeat = async (seat: 'A' | 'B' | 'referee') => {
    if (!activeRoom) return;
    const patch =
      seat === 'A'
        ? {player_a_id: null, player_a_provider: null, player_a_name: null}
        : seat === 'B'
          ? {player_b_id: null, player_b_provider: null, player_b_name: null}
          : {referee_id: null, referee_provider: null, referee_name: null};
    await handleUpdateRoomPatch(patch);
  };

  const handleRoomVote = async (side: SirenDeckSide) => {
    if (!activeRoom) return;
    if (!userId || !provider) {
      onOpenSignIn?.('Sign in to cast your vote in this battle room.');
      return;
    }
    const existing = roomVotes.find(
      (v) =>
        v.round_key === activeRoom.current_round &&
        v.voter_id === userId &&
        v.voter_provider === provider,
    );
    try {
      await sirenBattleService.castVote({
        roomId: activeRoom.id,
        roundKey: activeRoom.current_round,
        voterId: userId,
        voterProvider: provider,
        side,
        existingVote: existing ?? null,
      });
      const fresh = await sirenBattleService.fetchVotes(activeRoom.id);
      setRoomVotes(fresh);
    } catch (err) {
      showError('Vote failed', err);
    }
  };

  const handleCopyInviteLink = async () => {
    if (!activeRoom) return;
    const url = `${window.location.origin}/sirens/${activeRoom.room_code}`;
    try {
      await navigator.clipboard.writeText(url);
      showSuccess('Invite link copied', `Room ${activeRoom.room_code}`);
    } catch {
      showSuccess('Room Code', activeRoom.room_code);
    }
  };

  const handleDeleteRoom = async (roomId: string) => {
    if (deletingRoomId) return;
    setDeletingRoomId(roomId);
    try {
      await sirenBattleService.deleteRoom(roomId);
      setRooms((prev) => prev.filter((r) => r.id !== roomId));
      if (activeRoom?.id === roomId) {
        setActiveRoom(null);
        onNavigateRoomCode?.(undefined);
      }
      showSuccess('Battle room deleted');
    } catch (err) {
      showError('Could not delete room', err);
    } finally {
      setDeletingRoomId(null);
    }
  };

  const isHost = Boolean(
    activeRoom &&
      userId &&
      provider &&
      ((activeRoom.host_id === userId && activeRoom.host_provider === provider) ||
        profile?.is_owner === true),
  );
  const isPlayerA = Boolean(
    activeRoom &&
      userId &&
      provider &&
      activeRoom.player_a_id === userId &&
      activeRoom.player_a_provider === provider,
  );
  const isPlayerB = Boolean(
    activeRoom &&
      userId &&
      provider &&
      activeRoom.player_b_id === userId &&
      activeRoom.player_b_provider === provider,
  );
  const isReferee = Boolean(
    activeRoom &&
      userId &&
      provider &&
      activeRoom.referee_id === userId &&
      activeRoom.referee_provider === provider,
  );

  // Vote totals for active Live Room round (Solo Practice stays purely focused on soundcheck & EQ)
  const activeRoundKey: SirenBattleRound =
    arenaMode === 'rooms' && activeRoom ? activeRoom.current_round : 'freestyle';

  const liveVotesForRound = useMemo(() => {
    if (arenaMode !== 'rooms' || !activeRoom) return {A: 0, B: 0, myVote: null as SirenDeckSide | null};
    const roundList = roomVotes.filter((v) => v.round_key === activeRoundKey);
    const a = roundList.filter((v) => v.side === 'A').length;
    const b = roundList.filter((v) => v.side === 'B').length;
    const mine =
      userId && provider
        ? roundList.find((v) => v.voter_id === userId && v.voter_provider === provider)?.side ??
          null
        : null;
    return {A: a, B: b, myVote: mine};
  }, [arenaMode, activeRoom, roomVotes, activeRoundKey, userId, provider]);

  const votesA = liveVotesForRound.A;
  const votesB = liveVotesForRound.B;
  const myVote = liveVotesForRound.myVote;
  const totalVotes = votesA + votesB;
  const pctA = totalVotes > 0 ? Math.round((votesA / totalVotes) * 100) : 50;
  const pctB = totalVotes > 0 ? 100 - pctA : 50;

  const currentRoundMeta =
    BATTLE_ROUNDS.find((r) => r.id === activeRoundKey) ?? BATTLE_ROUNDS[0];

  const winnerSide: SirenDeckSide | null =
    arenaMode === 'rooms' && activeRoom ? activeRoom.winner_side : null;

  const isolatorSources = useMemo<IsolatorTrackSource[]>(() => {
    const list: IsolatorTrackSource[] = [];
    if (deckA.url) {
      list.push({
        id: 'deck-a',
        label: 'Deck A',
        title: deckA.title || 'Deck A Audio',
        url: deckA.url,
      });
    }
    if (deckB.url) {
      list.push({
        id: 'deck-b',
        label: 'Deck B',
        title: deckB.title || 'Deck B Audio',
        url: deckB.url,
      });
    }
    return list;
  }, [deckA.url, deckA.title, deckB.url, deckB.title]);

  const handleIsolatorPlaybackStart = useCallback(() => {
    setPauseSignalA((c) => c + 1);
    setPauseSignalB((c) => c + 1);
  }, []);

  const showingLobby = arenaMode === 'rooms' && !activeRoom;

  // Public "Coming Soon" Gate (Owner can unlock privately via Owner Preview)
  if (!isOwner || !ownerPreviewUnlocked) {
    return (
      <section aria-label="Siren Battles — Coming Soon" className="mx-auto max-w-2xl py-6 sm:py-10">
        <div className="relative overflow-hidden rounded-2xl border border-zinc-200/80 bg-[#0b0b0f] p-7 text-center text-white shadow-2xl sm:p-10 dark:border-white/[0.08]">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,rgba(229,169,60,0.12),transparent_58%)]"
          />

          <div className="relative mx-auto flex max-w-md flex-col items-center">
            {/* Pulsing Studio Audio Icon */}
            <div className="relative mb-5 flex h-16 w-16 items-center justify-center">
              {!prefersReducedMotion && !isLiteMode ? (
                <span
                  aria-hidden="true"
                  className="absolute inset-0 animate-ping rounded-2xl border border-[var(--aftloz-accent)]/40 bg-[var(--aftloz-accent)]/10 [animation-duration:2.6s]"
                />
              ) : null}
              <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-[var(--aftloz-accent-border)] bg-[var(--aftloz-accent-soft)] text-[var(--aftloz-accent)]">
                <Radio className="h-7 w-7" aria-hidden="true" />
              </div>
            </div>

            <h1 className="font-display text-xl font-extrabold tracking-tight text-white sm:text-2xl">
              Siren Battles — Coming Soon
            </h1>

            <p className="mt-2.5 max-w-sm text-sm leading-relaxed text-zinc-400">
              3-Band Audio Isolator &amp; Live 1v1 Drown-Out Battles launching soon.
            </p>

            <div className="mt-6 flex w-full flex-col items-center justify-center gap-2.5 sm:w-auto sm:flex-row">
              <a
                href="https://discord.gg/3djsa4egSN"
                target="_blank"
                rel="noopener noreferrer"
                className="aftloz-accent-bg inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl px-5 text-xs font-extrabold transition-all hover:brightness-110 sm:w-auto"
              >
                <span>Get Early Access in Discord</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>

              {onBackToFeed ? (
                <button
                  type="button"
                  onClick={onBackToFeed}
                  className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl border border-white/[0.1] bg-white/[0.04] px-4 text-xs font-semibold text-zinc-300 transition-colors hover:bg-white/[0.08] hover:text-white sm:w-auto"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Back to Live Feed</span>
                </button>
              ) : null}
            </div>

            {isOwner ? (
              <button
                type="button"
                onClick={() => setOwnerPreviewUnlocked(true)}
                className="mt-7 inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-1.5 font-mono text-[11px] font-semibold text-zinc-400 transition-colors hover:border-[var(--aftloz-accent-border)] hover:text-zinc-200"
              >
                <Lock className="h-3 w-3 text-[var(--aftloz-accent)]" aria-hidden="true" />
                <span>Owner Preview</span>
              </button>
            ) : null}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section aria-label="Siren Battles" className="mx-auto max-w-6xl space-y-5">
      {/* Cinematic Dark Studio Header (Owner Preview) */}
      <div className="relative overflow-hidden rounded-2xl border border-zinc-200/80 bg-[#0b0b0f] p-4 text-white sm:p-5 dark:border-white/[0.08]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_92%_10%,rgba(229,169,60,0.12),transparent_46%),radial-gradient(circle_at_8%_95%,rgba(255,255,255,0.04),transparent_42%)]"
        />

        <div className="relative flex flex-col gap-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--aftloz-accent-border)] bg-[var(--aftloz-accent-soft)] text-[var(--aftloz-accent)]">
              <Radio className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-display text-lg font-extrabold tracking-tight text-white sm:text-xl">
                  Siren Battles
                </h1>
                <span className="rounded-md border border-[var(--aftloz-accent-border)] bg-[var(--aftloz-accent-soft)] px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-[var(--aftloz-accent)]">
                  Owner Preview
                </span>
              </div>
              <p className="text-xs text-zinc-400">
                {arenaMode === 'practice'
                  ? 'Solo 3-band frequency isolator studio.'
                  : 'Private live 1v1 siren arenas & room controls.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Mode Switcher */}
            <div className="inline-flex items-center rounded-xl border border-white/[0.08] bg-white/[0.04] p-1">
              <button
                type="button"
                onClick={() => {
                  setArenaMode('practice');
                  setActiveRoom(null);
                  onNavigateRoomCode?.(undefined);
                }}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition-colors ${
                  arenaMode === 'practice'
                    ? 'aftloz-accent-bg'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                <Sliders className="h-3.5 w-3.5" />
                <span>Solo Practice</span>
              </button>
              <button
                type="button"
                onClick={() => setArenaMode('rooms')}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition-colors ${
                  arenaMode === 'rooms'
                    ? 'aftloz-accent-bg'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                <span>Live Battle Rooms</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setOwnerPreviewUnlocked(false)}
              className="inline-flex min-h-[34px] items-center rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 text-[11px] font-semibold text-zinc-400 transition-colors hover:bg-white/[0.08] hover:text-white"
            >
              Exit Preview
            </button>
          </div>
        </div>
      </div>

      {/* SOLO PRACTICE MODE — Clean 3-Band Audio Isolator Switches Only (No Voting UI) */}
      {arenaMode === 'practice' ? (
        <ThreeBandIsolator subtitle="Solo Practice · 3-Band Audio Isolator" />
      ) : showingLobby ? (
        /* LIVE BATTLE ROOMS LOBBY */
        <div className="grid gap-5 lg:grid-cols-12">
          {/* Create Flexible Room Card */}
          <form
            onSubmit={handleCreateRoom}
            className="aftloz-card space-y-4 rounded-2xl border border-zinc-200/80 p-5 lg:col-span-5 dark:border-white/[0.08]"
          >
            <div>
              <h2 className="font-display text-base font-extrabold text-zinc-900 dark:text-white">
                Create Battle Room
              </h2>
              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                Configure optional room rules and launch an arena.
              </p>
            </div>

            <div>
              <label
                htmlFor="siren-room-title"
                className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
              >
                Arena Title
              </label>
              <input
                id="siren-room-title"
                type="text"
                maxLength={70}
                value={createTitle}
                onChange={(e) => setCreateTitle(e.target.value)}
                placeholder="Siren Battle Arena"
                className="mt-1.5 min-h-[42px] w-full rounded-xl border border-zinc-200/80 bg-zinc-50 px-3.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[var(--aftloz-accent)] focus:outline-none dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-white"
              />
            </div>

            <div className="space-y-2 border-t border-zinc-200/70 pt-3 dark:border-white/[0.07]">
              <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                Room Options
              </p>
              <div className="grid grid-cols-2 gap-2 text-xs">
                {[
                  {
                    label: 'Crowd Voting',
                    val: createVotingEnabled,
                    set: setCreateVotingEnabled,
                  },
                  {
                    label: 'Allow Audience',
                    val: createAllowAudience,
                    set: setCreateAllowAudience,
                  },
                  {
                    label: '4-Round Format',
                    val: createStructuredRounds,
                    set: setCreateStructuredRounds,
                  },
                  {
                    label: 'Optional Referee',
                    val: createRequireReferee,
                    set: setCreateRequireReferee,
                  },
                  {
                    label: 'Claim Deck A',
                    val: createClaimDeckA,
                    set: setCreateClaimDeckA,
                  },
                ].map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    aria-pressed={opt.val}
                    onClick={() => opt.set((p) => !p)}
                    className={`flex min-h-[36px] items-center justify-between rounded-xl border px-3 font-semibold transition-colors ${
                      opt.val
                        ? 'aftloz-accent-soft'
                        : 'border-zinc-200/80 bg-zinc-50 text-zinc-500 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)] dark:text-zinc-400'
                    }`}
                  >
                    <span className="truncate text-[11px]">{opt.label}</span>
                    <span className="font-mono text-[10px] uppercase">
                      {opt.val ? 'ON' : 'OFF'}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <button
              type="submit"
              disabled={creatingRoom}
              className="aftloz-accent-bg flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 text-xs font-extrabold transition-all hover:brightness-110 disabled:opacity-50"
            >
              {creatingRoom ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              <span>{creatingRoom ? 'Creating Room...' : 'Launch Battle Room'}</span>
            </button>
          </form>

          {/* Join by Code & Active Rooms Directory */}
          <div className="space-y-4 lg:col-span-7">
            <form
              onSubmit={handleJoinByCode}
              className="aftloz-card flex flex-col gap-2.5 rounded-2xl border border-zinc-200/80 p-4 sm:flex-row sm:items-center dark:border-white/[0.08]"
            >
              <input
                type="text"
                maxLength={12}
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                placeholder="Enter invite code (e.g. AF7K2M)..."
                className="min-h-[42px] flex-1 rounded-xl border border-zinc-200/80 bg-zinc-50 px-3.5 font-mono text-xs uppercase tracking-wider text-zinc-900 placeholder:normal-case placeholder:tracking-normal placeholder:text-zinc-400 focus:border-[var(--aftloz-accent)] focus:outline-none dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-white"
              />
              <button
                type="submit"
                disabled={joiningCode || joinCodeInput.trim().length < 4}
                className="aftloz-accent-bg inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-xl px-5 text-xs font-extrabold hover:brightness-110 disabled:opacity-50"
              >
                {joiningCode ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                <span>Join Room</span>
              </button>
            </form>

            <div className="aftloz-card rounded-2xl border border-zinc-200/80 p-4 sm:p-5 dark:border-white/[0.08]">
              <div className="flex items-center justify-between gap-2 border-b border-zinc-200/70 pb-3 dark:border-white/[0.07]">
                <h2 className="font-display text-sm font-extrabold text-zinc-900 dark:text-white">
                  Battle Rooms
                </h2>
                <button
                  type="button"
                  onClick={() => void loadRoomsLobby()}
                  className="text-xs font-semibold text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white"
                >
                  Refresh
                </button>
              </div>

              {loadingRooms ? (
                <div className="mt-3 space-y-2.5">
                  {[0, 1].map((idx) => (
                    <div
                      key={idx}
                      className="aftloz-shimmer h-16 rounded-xl border border-zinc-200/70 bg-zinc-50 dark:border-white/[0.06] dark:bg-[var(--aftloz-bg)]"
                    />
                  ))}
                </div>
              ) : rooms.length === 0 ? (
                <div className="py-10 text-center">
                  <p className="text-sm font-bold text-zinc-900 dark:text-white">
                    No active rooms right now
                  </p>
                  <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                    Launch a battle room on the left to start testing.
                  </p>
                </div>
              ) : (
                <div className="mt-3 space-y-2.5">
                  {rooms.map((room) => {
                    const isDeleting = deletingRoomId === room.id;
                    return (
                      <div
                        key={room.id}
                        className="flex flex-col justify-between gap-3 rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3.5 sm:flex-row sm:items-center dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)]"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate text-sm font-bold text-zinc-900 dark:text-white">
                              {room.title}
                            </span>
                            <span className="rounded-md border border-zinc-300/80 px-1.5 py-0.5 font-mono text-[10px] font-bold text-zinc-600 dark:border-white/[0.12] dark:text-zinc-300">
                              {room.room_code}
                            </span>
                            <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--aftloz-accent)]">
                              {room.status}
                            </span>
                          </div>
                          <p className="mt-1 truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                            {room.player_a_name || 'Open Deck A'} vs{' '}
                            {room.player_b_name || 'Open Deck B'} ·{' '}
                            {room.allow_audience ? 'Audience Open' : 'Battlers Only'}
                          </p>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void enterRoomRecord(room)}
                            className="aftloz-accent-soft inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-xl border px-3.5 text-xs font-bold transition-colors hover:brightness-110"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>{room.player_b_id ? 'Watch / Enter' : 'Enter'}</span>
                          </button>

                          {isOwner ? (
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => void handleDeleteRoom(room.id)}
                              aria-label={`Delete room ${room.title}`}
                              title="Delete battle room"
                              className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-500 transition-colors hover:bg-rose-500/20 disabled:opacity-50"
                            >
                              {isDeleting ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Trash2 className="h-3.5 w-3.5" />
                              )}
                            </button>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        /* ACTIVE LIVE BATTLE ROOM (Streamlined Layout) */
        <div className="space-y-4">
          {activeRoom ? (
            <div className="aftloz-card overflow-hidden rounded-2xl border border-zinc-200/80 dark:border-white/[0.08]">
              {/* Unified Room Header */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 p-4">
                <div className="flex min-w-0 items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveRoom(null);
                      onNavigateRoomCode?.(undefined);
                    }}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-zinc-200/80 px-3 text-xs font-bold text-zinc-700 hover:bg-zinc-100 dark:border-white/[0.08] dark:text-zinc-200 dark:hover:bg-white/[0.06]"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    <span>Lobby</span>
                  </button>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="truncate font-display text-sm font-extrabold text-zinc-900 sm:text-base dark:text-white">
                        {activeRoom.title}
                      </h2>
                      <span className="rounded-md border border-[var(--aftloz-accent-border)] bg-[var(--aftloz-accent-soft)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--aftloz-accent)]">
                        {activeRoom.room_code}
                      </span>
                      <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                        {activeRoom.status}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      {roomPresenceCount} in room
                      {activeRoom.referee_name ? ` · Ref: ${activeRoom.referee_name}` : ''}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleCopyInviteLink()}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-zinc-200/80 bg-zinc-50 px-3 text-xs font-bold text-zinc-700 hover:border-zinc-300 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-200"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span>Invite</span>
                  </button>

                  {!isReferee && (!activeRoom.referee_id || isHost) ? (
                    <button
                      type="button"
                      onClick={() => void handleClaimSeat('referee')}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-zinc-200/80 px-3 text-xs font-semibold text-zinc-600 hover:text-zinc-900 dark:border-white/[0.08] dark:text-zinc-300 dark:hover:text-white"
                    >
                      <Gavel className="h-3.5 w-3.5" />
                      <span>Take Ref</span>
                    </button>
                  ) : isReferee ? (
                    <button
                      type="button"
                      onClick={() => void handleReleaseSeat('referee')}
                      className="aftloz-accent-soft inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border px-3 text-xs font-bold"
                    >
                      <Gavel className="h-3.5 w-3.5" />
                      <span>Leave Ref</span>
                    </button>
                  ) : null}

                  <button
                    type="button"
                    onClick={() => setRoomIsolatorOpen((p) => !p)}
                    className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-colors ${
                      roomIsolatorOpen
                        ? 'aftloz-accent-soft'
                        : 'border-zinc-200/80 text-zinc-600 hover:text-zinc-900 dark:border-white/[0.08] dark:text-zinc-300 dark:hover:text-white'
                    }`}
                  >
                    <Sliders className="h-3.5 w-3.5" />
                    <span>Isolator</span>
                  </button>

                  {isHost ? (
                    <button
                      type="button"
                      onClick={() => setRulesPanelOpen((p) => !p)}
                      className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border px-3 text-xs font-bold ${
                        rulesPanelOpen
                          ? 'aftloz-accent-soft'
                          : 'border-zinc-200/80 text-zinc-600 dark:border-white/[0.08] dark:text-zinc-300'
                      }`}
                    >
                      <Settings2 className="h-3.5 w-3.5" />
                      <span>Rules</span>
                    </button>
                  ) : null}

                  {isOwner || isHost ? (
                    <button
                      type="button"
                      disabled={deletingRoomId === activeRoom.id}
                      onClick={() => void handleDeleteRoom(activeRoom.id)}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 text-xs font-bold text-rose-500 transition-colors hover:bg-rose-500/20 disabled:opacity-50"
                    >
                      {deletingRoomId === activeRoom.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                      <span>Delete Room</span>
                    </button>
                  ) : null}
                </div>
              </div>

              {/* Host Optional Rules Drawer */}
              {isHost && rulesPanelOpen ? (
                <div className="space-y-3 border-t border-zinc-200/70 bg-zinc-50/50 p-4 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)]">
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {(
                      [
                        {key: 'voting_enabled', label: 'Crowd Voting'},
                        {key: 'allow_audience', label: 'Audience Join'},
                        {key: 'structured_rounds', label: '4-Round Format'},
                        {key: 'require_referee', label: 'Referee Badge'},
                      ] as const
                    ).map((item) => {
                      const val = activeRoom[item.key];
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() =>
                            void handleUpdateRoomPatch({
                              [item.key]: !val,
                              ...(item.key === 'structured_rounds'
                                ? {current_round: !val ? 'clearest' : 'freestyle'}
                                : {}),
                            })
                          }
                          className={`flex min-h-[36px] items-center justify-between rounded-xl border px-3 text-xs font-bold ${
                            val
                              ? 'aftloz-accent-soft'
                              : 'border-zinc-200/80 text-zinc-500 dark:border-white/[0.08] dark:text-zinc-400'
                          }`}
                        >
                          <span>{item.label}</span>
                          <span className="font-mono text-[10px]">{val ? 'ON' : 'OFF'}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="text-zinc-500 dark:text-zinc-400">Status:</span>
                    {(['open', 'live', 'finished'] as SirenBattleStatus[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => void handleUpdateRoomPatch({status: st})}
                        className={`rounded-lg border px-2.5 py-1 font-mono text-[10px] font-bold uppercase ${
                          activeRoom.status === st
                            ? 'aftloz-accent-soft'
                            : 'border-zinc-200/80 text-zinc-500 dark:border-white/[0.08] dark:text-zinc-400'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}

              {/* Compact Battle Transport & Rounds Strip */}
              <div className="flex flex-col gap-3 border-t border-zinc-200/70 bg-zinc-50/40 px-4 py-3 dark:border-white/[0.07] dark:bg-white/[0.02]">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="min-w-0">
                    <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--aftloz-accent)]">
                      {activeRoom.structured_rounds
                        ? `Round ${currentRoundMeta.index} · ${currentRoundMeta.label}`
                        : 'Freestyle 1v1'}
                    </p>
                    <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">
                      {activeRoundKey === 'freestyle'
                        ? 'Switch decks, tweak EQ, or blast both decks simultaneously.'
                        : currentRoundMeta.shortDesc}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleDrownOutBlastBoth}
                      className="aftloz-accent-bg inline-flex min-h-[34px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-extrabold transition-all hover:brightness-110"
                    >
                      <Flame className="h-3.5 w-3.5" />
                      <span>Blast Both</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setSoloAB((prev) => !prev)}
                      aria-pressed={soloAB}
                      className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                        soloAB
                          ? 'aftloz-accent-soft'
                          : 'border-zinc-200/80 bg-zinc-50 text-zinc-600 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-300'
                      }`}
                    >
                      <span>Solo A/B: {soloAB ? 'ON' : 'OFF'}</span>
                    </button>
                  </div>
                </div>

                {activeRoom.structured_rounds ? (
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                    {BATTLE_ROUNDS.map((r) => {
                      const selected = activeRoundKey === r.id;
                      const rWinner = activeRoom.round_winners?.[r.id] ?? null;
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => {
                            void handleUpdateRoomPatch({
                              current_round: r.id,
                              status: activeRoom.status === 'open' ? 'live' : activeRoom.status,
                            });
                          }}
                          className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-colors ${
                            selected
                              ? 'border-[var(--aftloz-accent)] bg-[var(--aftloz-accent-soft)]'
                              : 'border-zinc-200/80 bg-white hover:border-zinc-300 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)] dark:hover:border-white/[0.15]'
                          }`}
                        >
                          <span className="truncate text-xs font-bold text-zinc-900 dark:text-white">
                            <span className="mr-1.5 font-mono text-[10px] text-zinc-400">
                              {r.index}
                            </span>
                            {r.label}
                          </span>
                          {rWinner ? (
                            <span className="shrink-0 font-mono text-[10px] font-extrabold text-[var(--aftloz-accent)]">
                              {rWinner}
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}

          {/* Winner Banner (Live Battle Rooms only) */}
          {activeRoom && winnerSide ? (
            <motion.div
              initial={prefersReducedMotion ? false : {opacity: 0, scale: 0.985}}
              animate={{opacity: 1, scale: 1}}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--aftloz-accent)] bg-[#0b0b0f] px-5 py-4 text-white"
            >
              <div className="flex items-center gap-3">
                <span className="aftloz-accent-bg flex h-10 w-10 items-center justify-center rounded-xl">
                  <Crown className="h-5 w-5" />
                </span>
                <div>
                  <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--aftloz-accent)]">
                    Battle Winner Crowned
                  </p>
                  <p className="font-display text-base font-extrabold">
                    Deck {winnerSide} Wins
                    {winnerSide === 'A' && (activeRoom.player_a_name || deckA.title)
                      ? ` · ${activeRoom.player_a_name || deckA.title}`
                      : ''}
                    {winnerSide === 'B' && (activeRoom.player_b_name || deckB.title)
                      ? ` · ${activeRoom.player_b_name || deckB.title}`
                      : ''}
                  </p>
                </div>
              </div>
              {isHost || isReferee ? (
                <button
                  type="button"
                  onClick={() =>
                    void handleUpdateRoomPatch({winner_side: null, status: 'live'})
                  }
                  className="rounded-xl border border-white/15 px-3 py-1.5 text-xs font-bold text-zinc-300 hover:text-white"
                >
                  Rematch
                </button>
              ) : null}
            </motion.div>
          ) : null}

          {/* Dual Decks */}
          <div className="grid gap-4 lg:grid-cols-2">
            <SirenDeckCard
              deckId="A"
              deck={deckA}
              seatOwnerLabel={activeRoom?.player_a_name}
              isMySeat={isPlayerA}
              canClaimSeat={Boolean(activeRoom && !activeRoom.player_a_id)}
              canReleaseSeat={isPlayerA}
              canEditTrack={
                isPlayerA ||
                isHost ||
                Boolean(activeRoom && !activeRoom.player_a_id)
              }
              isWinner={winnerSide === 'A'}
              onClaimSeat={() => void handleClaimSeat('A')}
              onReleaseSeat={() => void handleReleaseSeat('A')}
              onSelectFile={(id, file) => void handleSelectFile(id, file)}
              onClearFile={(id) => void handleClearFile(id)}
              onPlayStateChange={handlePlayStateChange}
              onToggleBoost={handleToggleBoost}
              onUpdateEq={handleUpdateEq}
              onToggleLoop={handleToggleLoop}
              onDurationChange={handleDurationChange}
              onError={handleDeckError}
              externalPauseSignal={pauseSignalA}
              remoteCommandSignal={remoteCmdA}
              onWillPlay={handleWillPlay}
              onBroadcastPause={handleBroadcastPause}
              onBroadcastSeek={handleBroadcastSeek}
            />

            <SirenDeckCard
              deckId="B"
              deck={deckB}
              seatOwnerLabel={activeRoom?.player_b_name}
              isMySeat={isPlayerB}
              canClaimSeat={Boolean(activeRoom && !activeRoom.player_b_id)}
              canReleaseSeat={isPlayerB}
              canEditTrack={
                isPlayerB ||
                isHost ||
                Boolean(activeRoom && !activeRoom.player_b_id)
              }
              isWinner={winnerSide === 'B'}
              onClaimSeat={() => void handleClaimSeat('B')}
              onReleaseSeat={() => void handleReleaseSeat('B')}
              onSelectFile={(id, file) => void handleSelectFile(id, file)}
              onClearFile={(id) => void handleClearFile(id)}
              onPlayStateChange={handlePlayStateChange}
              onToggleBoost={handleToggleBoost}
              onUpdateEq={handleUpdateEq}
              onToggleLoop={handleToggleLoop}
              onDurationChange={handleDurationChange}
              onError={handleDeckError}
              externalPauseSignal={pauseSignalB}
              remoteCommandSignal={remoteCmdB}
              onWillPlay={handleWillPlay}
              onBroadcastPause={handleBroadcastPause}
              onBroadcastSeek={handleBroadcastSeek}
            />
          </div>

          {/* Collapsible 3-Band Frequency Isolator inside Battle Room */}
          {roomIsolatorOpen ? (
            <ThreeBandIsolator
              sources={isolatorSources}
              subtitle="Room Deck · 3-Band Isolator"
              onPlaybackStart={handleIsolatorPlaybackStart}
            />
          ) : null}

          {/* Voting & Crown Winner Bar (Live Battle Rooms only) */}
          {activeRoom && activeRoom.voting_enabled !== false ? (
            <div className="aftloz-card rounded-2xl border border-zinc-200/80 p-4 sm:p-5 dark:border-white/[0.08]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-extrabold text-zinc-900 dark:text-white">
                    {currentRoundMeta.label} Voting
                  </h3>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    {totalVotes === 0
                      ? 'Cast a vote to score Deck A vs Deck B.'
                      : `${totalVotes} ${totalVotes === 1 ? 'vote' : 'votes'} cast`}
                  </p>
                </div>

                {(isHost || isReferee) && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void handleUpdateRoomPatch({
                          winner_side: 'A',
                          status: 'finished',
                          round_winners: {
                            ...activeRoom.round_winners,
                            [activeRoundKey]: 'A',
                          },
                        })
                      }
                      className="rounded-lg border border-zinc-200/80 px-2.5 py-1 text-[11px] font-bold text-zinc-700 hover:border-[var(--aftloz-accent)] dark:border-white/[0.08] dark:text-zinc-200"
                    >
                      Crown A
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void handleUpdateRoomPatch({
                          winner_side: 'B',
                          status: 'finished',
                          round_winners: {
                            ...activeRoom.round_winners,
                            [activeRoundKey]: 'B',
                          },
                        })
                      }
                      className="rounded-lg border border-zinc-200/80 px-2.5 py-1 text-[11px] font-bold text-zinc-700 hover:border-[var(--aftloz-accent)] dark:border-white/[0.08] dark:text-zinc-200"
                    >
                      Crown B
                    </button>
                  </div>
                )}
              </div>

              <div className="mt-3.5 grid gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => void handleRoomVote('A')}
                  className={`flex min-h-[44px] items-center justify-between rounded-xl border px-4 text-xs font-bold transition-colors ${
                    myVote === 'A'
                      ? 'aftloz-accent-soft'
                      : 'border-zinc-200/80 bg-zinc-50 text-zinc-800 hover:border-zinc-300 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-100'
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    {myVote === 'A' ? <Check className="h-3.5 w-3.5 shrink-0" /> : null}
                    <span className="truncate">
                      Vote Deck A{deckA.title ? ` · ${deckA.title}` : ''}
                    </span>
                  </span>
                  <span className="font-mono tabular-nums">
                    {votesA} ({totalVotes > 0 ? `${pctA}%` : '0%'})
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleRoomVote('B')}
                  className={`flex min-h-[44px] items-center justify-between rounded-xl border px-4 text-xs font-bold transition-colors ${
                    myVote === 'B'
                      ? 'aftloz-accent-soft'
                      : 'border-zinc-200/80 bg-zinc-50 text-zinc-800 hover:border-zinc-300 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-100'
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    {myVote === 'B' ? <Check className="h-3.5 w-3.5 shrink-0" /> : null}
                    <span className="truncate">
                      Vote Deck B{deckB.title ? ` · ${deckB.title}` : ''}
                    </span>
                  </span>
                  <span className="font-mono tabular-nums">
                    {votesB} ({totalVotes > 0 ? `${pctB}%` : '0%'})
                  </span>
                </button>
              </div>

              <div className="mt-3 flex h-2 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-white/[0.08]">
                <div
                  className="h-full bg-[var(--aftloz-accent)] transition-[width] duration-300"
                  style={{width: `${totalVotes > 0 ? pctA : 50}%`}}
                />
                <div
                  className="h-full bg-zinc-400 transition-[width] duration-300 dark:bg-zinc-600"
                  style={{width: `${totalVotes > 0 ? pctB : 50}%`}}
                />
              </div>
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}
