import {
  Check,
  Pause,
  Play,
  Radio,
  Repeat,
  RotateCcw,
  Trash2,
  UploadCloud,
  Volume2,
  Zap,
} from 'lucide-react';
import {motion, useReducedMotion} from 'motion/react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type MouseEvent,
} from 'react';
import {useToast} from '../../context/ToastContext';
import {formatAudioTime, formatFileSize} from '../../lib/formatters';
import {AUDIO_EXTENSION_REGEX} from '../../lib/validation';
import {EqualizerBars} from '../layout/MotionPrimitives';

type DeckId = 'A' | 'B';

interface DeckAudioGraph {
  ctx: AudioContext;
  source: MediaElementAudioSourceNode;
  highShelf: BiquadFilterNode;
  presencePeak: BiquadFilterNode;
  gainNode: GainNode;
  compressor: DynamicsCompressorNode;
}

interface DeckState {
  file: File | null;
  url: string | null;
  title: string;
  duration: number;
  isPlaying: boolean;
  loop: boolean;
  boostOn: boolean;
  error: string | null;
}

const INITIAL_DECK: DeckState = {
  file: null,
  url: null,
  title: '',
  duration: 0,
  isPlaying: false,
  loop: true,
  boostOn: false,
  error: null,
};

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

function SirenDeckCard({
  deckId,
  deck,
  onSelectFile,
  onClearFile,
  onPlayStateChange,
  onToggleBoost,
  onToggleLoop,
  onDurationChange,
  onError,
  externalPauseSignal,
  onWillPlay,
}: {
  deckId: DeckId;
  deck: DeckState;
  onSelectFile: (deckId: DeckId, file: File) => void;
  onClearFile: (deckId: DeckId) => void;
  onPlayStateChange: (deckId: DeckId, playing: boolean) => void;
  onToggleBoost: (deckId: DeckId) => void;
  onToggleLoop: (deckId: DeckId) => void;
  onDurationChange: (deckId: DeckId, duration: number) => void;
  onError: (deckId: DeckId, message: string) => void;
  externalPauseSignal: number;
  onWillPlay: (deckId: DeckId) => void;
}) {
  const prefersReducedMotion = useReducedMotion();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const graphRef = useRef<DeckAudioGraph | null>(null);
  const sourceAttachedRef = useRef(false);
  const trackBarRef = useRef<HTMLDivElement | null>(null);
  const fillRef = useRef<HTMLDivElement | null>(null);
  const clockRef = useRef<HTMLSpanElement | null>(null);
  const rafRef = useRef<number | null>(null);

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
      highShelf.gain.value = deck.boostOn ? 7.5 : 0;

      const presencePeak = ctx.createBiquadFilter();
      presencePeak.type = 'peaking';
      presencePeak.frequency.value = 4200;
      presencePeak.Q.value = 1.1;
      presencePeak.gain.value = deck.boostOn ? 3.5 : 0;

      const gainNode = ctx.createGain();
      gainNode.gain.value = deck.boostOn ? 1.45 : 1.0;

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
  }, [deck.boostOn]);

  // Apply boost parameters smoothly whenever boostOn changes
  useEffect(() => {
    const graph = graphRef.current;
    if (!graph) return;
    const now = graph.ctx.currentTime;
    graph.highShelf.gain.setTargetAtTime(deck.boostOn ? 7.5 : 0, now, 0.02);
    graph.presencePeak.gain.setTargetAtTime(deck.boostOn ? 3.5 : 0, now, 0.02);
    graph.gainNode.gain.setTargetAtTime(deck.boostOn ? 1.45 : 1.0, now, 0.02);
  }, [deck.boostOn]);

  // Pause externally when Solo A/B switches to the other deck
  useEffect(() => {
    if (externalPauseSignal === 0) return;
    const audioEl = audioRef.current;
    if (audioEl && !audioEl.paused) {
      audioEl.pause();
    }
  }, [externalPauseSignal]);

  // 60fps progress + clock updates via rAF while playing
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

    if (!deck.isPlaying) {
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
        const dur = Number.isFinite(audioEl.duration) && audioEl.duration > 0 ? audioEl.duration : deck.duration;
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
  }, [deck.isPlaying, deck.duration]);

  // Clean up AudioContext on unmount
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
      return;
    }

    onWillPlay(deckId);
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
      onWillPlay(deckId);
      await ensureAudioGraph();
      await audioEl.play().catch(() => undefined);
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
  };

  const handleFileInput = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    onSelectFile(deckId, file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  return (
    <div
      className={`aftloz-card flex flex-col justify-between rounded-2xl border p-4 sm:p-5 transition-colors ${
        deck.isPlaying
          ? 'border-[var(--aftloz-accent)]'
          : 'border-zinc-200/80 dark:border-white/[0.08]'
      }`}
    >
      <div>
        {/* Deck Header & Custom 2-Position Boost Switch */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200/70 pb-3.5 dark:border-white/[0.07]">
          <div className="flex items-center gap-2.5">
            <span
              className={`flex h-8 w-8 items-center justify-center rounded-lg border font-mono text-xs font-extrabold ${
                deck.isPlaying
                  ? 'aftloz-accent-bg border-transparent'
                  : 'border-zinc-200/80 bg-zinc-50 text-zinc-700 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-200'
              }`}
            >
              {deckId}
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-display text-sm font-extrabold text-zinc-900 dark:text-white">
                  Deck {deckId}
                </h2>
                {deck.isPlaying ? <EqualizerBars playing /> : null}
              </div>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                {deck.boostOn ? 'High-end siren boost (+7.5 dB)' : 'Flat reference bypass'}
              </p>
            </div>
          </div>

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
            className={`group inline-flex min-h-[40px] items-center gap-2 rounded-xl border px-2.5 py-1.5 text-xs font-bold transition-colors ${
              deck.boostOn
                ? 'aftloz-accent-soft'
                : 'border-zinc-200/80 bg-zinc-50 text-zinc-600 hover:border-zinc-300 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-300'
            }`}
          >
            <Zap
              className={`h-3.5 w-3.5 transition-colors ${
                deck.boostOn ? 'aftloz-accent-text' : 'text-zinc-400'
              }`}
              aria-hidden="true"
            />
            <span className="font-mono text-[10px] uppercase tracking-wider">
              {deck.boostOn ? 'Boost ON' : 'Boost OFF'}
            </span>
            <span
              aria-hidden="true"
              className={`relative flex h-5 w-9 items-center rounded-full border p-0.5 transition-colors ${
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
                    : {type: 'spring', stiffness: 500, damping: 32}
                }
                className={`h-3.5 w-3.5 rounded-full shadow-sm ${
                  deck.boostOn
                    ? 'ml-auto bg-[var(--aftloz-accent-contrast)]'
                    : 'bg-white dark:bg-zinc-300'
                }`}
              />
            </span>
          </button>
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
          loop={deck.loop}
          preload="metadata"
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) {
              onDurationChange(deckId, d);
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
        {!deck.url ? (
          <label
            htmlFor={`siren-deck-file-${deckId}`}
            className="mt-4 flex min-h-[120px] cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-zinc-300 bg-zinc-50/70 p-4 text-center transition-colors hover:border-[var(--aftloz-accent)] dark:border-white/[0.12] dark:bg-[var(--aftloz-bg)]"
          >
            <UploadCloud className="aftloz-accent-text h-6 w-6" aria-hidden="true" />
            <div>
              <p className="text-xs font-bold text-zinc-900 dark:text-white">
                Load Siren Audio for Deck {deckId}
              </p>
              <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                MP3, WAV, M4A, AAC, OGG, FLAC · Runs locally in your browser
              </p>
            </div>
          </label>
        ) : (
          <div className="mt-4 space-y-3.5">
            <div className="flex items-center justify-between gap-2.5 rounded-xl border border-zinc-200/80 bg-zinc-50/75 px-3 py-2.5 dark:border-white/[0.07] dark:bg-[var(--aftloz-bg)]">
              <div className="flex min-w-0 items-center gap-2.5">
                <Volume2 className="aftloz-accent-text h-4 w-4 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-zinc-900 dark:text-white">
                    {deck.title}
                  </p>
                  {deck.file ? (
                    <p className="font-mono text-[10px] text-zinc-500 dark:text-zinc-400">
                      {formatFileSize(deck.file.size)}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <label
                  htmlFor={`siren-deck-file-${deckId}`}
                  className="inline-flex min-h-[32px] cursor-pointer items-center rounded-lg border border-zinc-200/80 bg-white px-2.5 text-[11px] font-semibold text-zinc-700 hover:border-zinc-300 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)] dark:text-zinc-200"
                >
                  Replace
                </label>
                <button
                  type="button"
                  onClick={() => onClearFile(deckId)}
                  aria-label={`Remove audio from Deck ${deckId}`}
                  className="flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg text-zinc-400 hover:bg-rose-500/12 hover:text-rose-500"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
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
                  className="h-full w-0 rounded-full bg-[var(--aftloz-accent)] transition-none"
                />
              </div>

              <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
                <span ref={clockRef} className="font-mono font-semibold tabular-nums">
                  0:00 / {formatAudioTime(deck.duration)}
                </span>
                <span className="font-mono text-[10px] uppercase tracking-wider">
                  {deck.boostOn ? 'Siren EQ + Limiter' : 'Bypass'}
                </span>
              </div>
            </div>

            {/* Transport Controls */}
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleTogglePlay()}
                  className="aftloz-accent-bg inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 text-xs font-extrabold transition-all hover:brightness-110"
                >
                  {deck.isPlaying ? (
                    <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
                  ) : (
                    <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                  )}
                  <span>{deck.isPlaying ? 'Pause' : 'Play'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleRestart()}
                  aria-label={`Restart Deck ${deckId}`}
                  title="Restart from 0:00"
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-zinc-200/80 bg-zinc-50 text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-300 dark:hover:bg-white/[0.06] dark:hover:text-white"
                >
                  <RotateCcw className="h-4 w-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => onToggleLoop(deckId)}
                aria-pressed={deck.loop}
                className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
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

export function SirenBattlesView() {
  const {showError} = useToast();
  const [deckA, setDeckA] = useState<DeckState>(INITIAL_DECK);
  const [deckB, setDeckB] = useState<DeckState>(INITIAL_DECK);
  const [soloAB, setSoloAB] = useState(true);
  const [pauseSignalA, setPauseSignalA] = useState(0);
  const [pauseSignalB, setPauseSignalB] = useState(0);
  const [votes, setVotes] = useState<{A: number; B: number}>({A: 0, B: 0});
  const [myVote, setMyVote] = useState<DeckId | null>(null);

  const objectUrlsRef = useRef<{A: string | null; B: string | null}>({A: null, B: null});

  // Clean up object URLs on unmount
  useEffect(() => {
    const urls = objectUrlsRef.current;
    return () => {
      if (urls.A) URL.revokeObjectURL(urls.A);
      if (urls.B) URL.revokeObjectURL(urls.B);
    };
  }, []);

  const handleSelectFile = useCallback(
    (deckId: DeckId, file: File) => {
      if (!isAcceptedAudioFile(file)) {
        showError('Unsupported audio file', 'Choose an MP3, WAV, M4A, AAC, OGG, FLAC, or OPUS file.');
        return;
      }

      const prevUrl = objectUrlsRef.current[deckId];
      if (prevUrl) {
        URL.revokeObjectURL(prevUrl);
      }
      const nextUrl = URL.createObjectURL(file);
      objectUrlsRef.current[deckId] = nextUrl;

      const updater = (prev: DeckState): DeckState => ({
        ...prev,
        file,
        url: nextUrl,
        title: file.name.replace(/\.[^/.]+$/, '') || `Deck ${deckId} Siren`,
        duration: 0,
        isPlaying: false,
        error: null,
      });

      if (deckId === 'A') setDeckA(updater);
      else setDeckB(updater);
    },
    [showError],
  );

  const handleClearFile = useCallback((deckId: DeckId) => {
    const prevUrl = objectUrlsRef.current[deckId];
    if (prevUrl) {
      URL.revokeObjectURL(prevUrl);
      objectUrlsRef.current[deckId] = null;
    }
    if (deckId === 'A') setDeckA((prev) => ({...INITIAL_DECK, boostOn: prev.boostOn, loop: prev.loop}));
    else setDeckB((prev) => ({...INITIAL_DECK, boostOn: prev.boostOn, loop: prev.loop}));
  }, []);

  const handlePlayStateChange = useCallback((deckId: DeckId, playing: boolean) => {
    if (deckId === 'A') {
      setDeckA((prev) => (prev.isPlaying === playing ? prev : {...prev, isPlaying: playing}));
    } else {
      setDeckB((prev) => (prev.isPlaying === playing ? prev : {...prev, isPlaying: playing}));
    }
  }, []);

  const handleToggleBoost = useCallback((deckId: DeckId) => {
    if (deckId === 'A') {
      setDeckA((prev) => ({...prev, boostOn: !prev.boostOn}));
    } else {
      setDeckB((prev) => ({...prev, boostOn: !prev.boostOn}));
    }
  }, []);

  const handleToggleLoop = useCallback((deckId: DeckId) => {
    if (deckId === 'A') {
      setDeckA((prev) => ({...prev, loop: !prev.loop}));
    } else {
      setDeckB((prev) => ({...prev, loop: !prev.loop}));
    }
  }, []);

  const handleDurationChange = useCallback((deckId: DeckId, duration: number) => {
    if (deckId === 'A') {
      setDeckA((prev) => ({...prev, duration}));
    } else {
      setDeckB((prev) => ({...prev, duration}));
    }
  }, []);

  const handleDeckError = useCallback((deckId: DeckId, message: string) => {
    if (deckId === 'A') {
      setDeckA((prev) => ({...prev, error: message, isPlaying: false}));
    } else {
      setDeckB((prev) => ({...prev, error: message, isPlaying: false}));
    }
  }, []);

  const handleWillPlay = useCallback(
    (deckId: DeckId) => {
      if (!soloAB) return;
      if (deckId === 'A') {
        setPauseSignalB((c) => c + 1);
      } else {
        setPauseSignalA((c) => c + 1);
      }
    },
    [soloAB],
  );

  const handleVote = (choice: DeckId) => {
    setVotes((prev) => {
      if (myVote === choice) {
        setMyVote(null);
        return {
          ...prev,
          [choice]: Math.max(0, prev[choice] - 1),
        };
      }
      const next = {...prev};
      if (myVote) {
        next[myVote] = Math.max(0, next[myVote] - 1);
      }
      next[choice] += 1;
      setMyVote(choice);
      return next;
    });
  };

  const totalVotes = votes.A + votes.B;
  const pctA = totalVotes > 0 ? Math.round((votes.A / totalVotes) * 100) : 50;
  const pctB = totalVotes > 0 ? 100 - pctA : 50;

  return (
    <section aria-label="Siren Battles" className="mx-auto max-w-6xl space-y-5">
      {/* Studio Header */}
      <div className="aftloz-card flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200/80 p-4 sm:p-5 dark:border-white/[0.08]">
        <div className="flex items-center gap-3">
          <div className="aftloz-accent-soft flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border">
            <Radio className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="font-display text-lg font-extrabold tracking-tight text-zinc-900 sm:text-xl dark:text-white">
              Siren Battles
            </h1>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Load two sirens, toggle the real-time studio EQ boost ON/OFF, and compare Deck A vs Deck B.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setSoloAB((prev) => !prev)}
          aria-pressed={soloAB}
          className={`inline-flex min-h-[38px] items-center gap-2 rounded-xl border px-3.5 text-xs font-semibold transition-colors ${
            soloAB
              ? 'aftloz-accent-soft'
              : 'border-zinc-200/80 bg-zinc-50 text-zinc-600 hover:text-zinc-900 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-300'
          }`}
        >
          <span>Solo A/B Switch: {soloAB ? 'ON' : 'OFF'}</span>
        </button>
      </div>

      {/* Head-to-Head Dual Decks */}
      <div className="grid gap-4 lg:grid-cols-2">
        <SirenDeckCard
          deckId="A"
          deck={deckA}
          onSelectFile={handleSelectFile}
          onClearFile={handleClearFile}
          onPlayStateChange={handlePlayStateChange}
          onToggleBoost={handleToggleBoost}
          onToggleLoop={handleToggleLoop}
          onDurationChange={handleDurationChange}
          onError={handleDeckError}
          externalPauseSignal={pauseSignalA}
          onWillPlay={handleWillPlay}
        />

        <SirenDeckCard
          deckId="B"
          deck={deckB}
          onSelectFile={handleSelectFile}
          onClearFile={handleClearFile}
          onPlayStateChange={handlePlayStateChange}
          onToggleBoost={handleToggleBoost}
          onToggleLoop={handleToggleLoop}
          onDurationChange={handleDurationChange}
          onError={handleDeckError}
          externalPauseSignal={pauseSignalB}
          onWillPlay={handleWillPlay}
        />
      </div>

      {/* Head-to-Head Vote Comparison Bar */}
      <div className="aftloz-card rounded-2xl border border-zinc-200/80 p-4 sm:p-5 dark:border-white/[0.08]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-extrabold text-zinc-900 dark:text-white">
              Battle Scoreboard
            </h2>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
              {totalVotes === 0
                ? 'Cast a vote to score Deck A vs Deck B.'
                : `${totalVotes} ${totalVotes === 1 ? 'vote' : 'votes'} cast`}
            </p>
          </div>

          {totalVotes > 0 ? (
            <button
              type="button"
              onClick={() => {
                setVotes({A: 0, B: 0});
                setMyVote(null);
              }}
              className="text-xs font-semibold text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white"
            >
              Reset Score
            </button>
          ) : null}
        </div>

        <div className="mt-3.5 grid gap-2.5 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => handleVote('A')}
            className={`flex min-h-[44px] items-center justify-between rounded-xl border px-4 text-xs font-bold transition-colors ${
              myVote === 'A'
                ? 'aftloz-accent-soft'
                : 'border-zinc-200/80 bg-zinc-50 text-zinc-800 hover:border-zinc-300 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-100'
            }`}
          >
            <span className="flex items-center gap-2">
              {myVote === 'A' ? <Check className="h-3.5 w-3.5" /> : null}
              <span className="truncate">
                Vote Deck A{deckA.title ? ` · ${deckA.title}` : ''}
              </span>
            </span>
            <span className="font-mono tabular-nums">
              {votes.A} ({totalVotes > 0 ? `${pctA}%` : '0%'})
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleVote('B')}
            className={`flex min-h-[44px] items-center justify-between rounded-xl border px-4 text-xs font-bold transition-colors ${
              myVote === 'B'
                ? 'aftloz-accent-soft'
                : 'border-zinc-200/80 bg-zinc-50 text-zinc-800 hover:border-zinc-300 dark:border-white/[0.08] dark:bg-[var(--aftloz-bg)] dark:text-zinc-100'
            }`}
          >
            <span className="flex items-center gap-2">
              {myVote === 'B' ? <Check className="h-3.5 w-3.5" /> : null}
              <span className="truncate">
                Vote Deck B{deckB.title ? ` · ${deckB.title}` : ''}
              </span>
            </span>
            <span className="font-mono tabular-nums">
              {votes.B} ({totalVotes > 0 ? `${pctB}%` : '0%'})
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
    </section>
  );
}
