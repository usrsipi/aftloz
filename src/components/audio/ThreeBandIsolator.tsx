import {AlertCircle, Pause, Play, Sliders, Upload, Volume2} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type DragEvent,
} from 'react';
import {useAudioPlayer} from '../../context/AudioPlayerContext';
import {usePerformance} from '../../context/PerformanceContext';
import {optimizeAudioStreamUrl} from '../../lib/cloudinaryUrl';
import {isSafeHttpUrl} from '../../lib/validation';

export interface IsolatorTrackSource {
  id: string;
  label: string;
  title: string;
  url: string;
}

interface ThreeBandIsolatorProps {
  sources?: IsolatorTrackSource[];
  subtitle?: string;
  onPlaybackStart?: () => void;
  className?: string;
}

type BandId = 'low' | 'mid' | 'high';

interface BandConfig {
  id: BandId;
  label: string;
  range: string;
  accent: string;
  accentBorder: string;
  accentGlow: string;
  filterType: BiquadFilterType;
  frequency: number;
  q: number;
  waveFreq: number;
  waveSpeed: number;
  waveOffset: number;
}

interface BandState {
  on: boolean;
  gain: number;
}

interface BandAudioNodes {
  filter: BiquadFilterNode;
  gain: GainNode;
}

const BAND_CONFIGS: readonly BandConfig[] = [
  {
    id: 'low',
    label: 'Low',
    range: '20 – 220 Hz',
    accent: '#fb7185',
    accentBorder: 'rgba(251, 113, 133, 0.42)',
    accentGlow: 'rgba(251, 113, 133, 0.14)',
    filterType: 'lowpass',
    frequency: 220,
    q: 0.5,
    waveFreq: 0.022,
    waveSpeed: 1.0,
    waveOffset: 0,
  },
  {
    id: 'mid',
    label: 'Mid',
    range: '220 – 2.4 kHz',
    accent: '#fbbf24',
    accentBorder: 'rgba(251, 191, 36, 0.42)',
    accentGlow: 'rgba(251, 191, 36, 0.14)',
    filterType: 'bandpass',
    frequency: 820,
    q: 0.55,
    waveFreq: 0.036,
    waveSpeed: 1.45,
    waveOffset: 2.1,
  },
  {
    id: 'high',
    label: 'High',
    range: '2.4 – 18 kHz',
    accent: '#38bdf8',
    accentBorder: 'rgba(56, 189, 248, 0.42)',
    accentGlow: 'rgba(56, 189, 248, 0.14)',
    filterType: 'highpass',
    frequency: 2400,
    q: 0.5,
    waveFreq: 0.054,
    waveSpeed: 1.9,
    waveOffset: 4.2,
  },
];

const INITIAL_BANDS: Record<BandId, BandState> = {
  low: {on: true, gain: 1.0},
  mid: {on: true, gain: 1.0},
  high: {on: true, gain: 1.0},
};

const CANVAS_W = 448;
const CANVAS_H = 54;

function resolvePlayableAudioUrl(rawUrl: string): string {
  if (!rawUrl) return '';
  if (rawUrl.startsWith('blob:')) return rawUrl;
  if (!isSafeHttpUrl(rawUrl)) return '';
  return optimizeAudioStreamUrl(rawUrl);
}

export function ThreeBandIsolator({
  sources = [],
  subtitle = '3-Band Audio Isolator',
  onPlaybackStart,
  className = '',
}: ThreeBandIsolatorProps) {
  const {pauseAll: pauseGlobalPlayer} = useAudioPlayer();
  const {isLiteMode} = usePerformance();
  const rawUid = useId();
  const uid = useMemo(() => rawUid.replace(/[^a-zA-Z0-9_-]/g, ''), [rawUid]);

  const [bands, setBands] = useState<Record<BandId, BandState>>(INITIAL_BANDS);
  const [masterVolume, setMasterVolume] = useState(0.85);
  const [sourceMode, setSourceMode] = useState<string>('demo');
  const [trackTitle, setTrackTitle] = useState('Soft Ambient Groove');
  const [isPlaying, setIsPlaying] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [attachedFileTitle, setAttachedFileTitle] = useState<string | null>(null);

  const bandsRef = useRef(bands);
  bandsRef.current = bands;
  const masterVolRef = useRef(masterVolume);
  masterVolRef.current = masterVolume;
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const isLiteModeRef = useRef(isLiteMode);
  isLiteModeRef.current = isLiteMode;
  const sourceModeRef = useRef(sourceMode);
  sourceModeRef.current = sourceMode;

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const waveCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceBusRef = useRef<GainNode | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const bandNodesRef = useRef<Partial<Record<BandId, BandAudioNodes>>>({});
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const mediaSourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const demoTimerRef = useRef<number | null>(null);
  const demoStepRef = useRef(0);
  const rafIdRef = useRef<number | null>(null);

  const clearDemoTimer = useCallback(() => {
    if (demoTimerRef.current !== null) {
      window.clearInterval(demoTimerRef.current);
      demoTimerRef.current = null;
    }
  }, []);

  const syncBandGain = useCallback((id: BandId, state: BandState) => {
    const ctx = audioCtxRef.current;
    const node = bandNodesRef.current[id];
    if (!ctx || !node) return;
    const target = state.on ? state.gain : 0;
    node.gain.gain.setTargetAtTime(target, ctx.currentTime, 0.045);
  }, []);

  // Safe lazy AudioContext initialization — strictly called inside user gestures
  const ensureAudioGraph = useCallback((): AudioContext | null => {
    if (typeof window === 'undefined') return null;

    if (!audioCtxRef.current) {
      const AudioCtxCtor =
        window.AudioContext ||
        (window as unknown as {webkitAudioContext?: typeof AudioContext})
          .webkitAudioContext;
      if (!AudioCtxCtor) return null;

      const ctx = new AudioCtxCtor();
      const sourceBus = ctx.createGain();
      const masterGain = ctx.createGain();
      masterGain.gain.value = masterVolRef.current;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.88;

      const createdNodes: Partial<Record<BandId, BandAudioNodes>> = {};
      BAND_CONFIGS.forEach((cfg) => {
        const filter = ctx.createBiquadFilter();
        filter.type = cfg.filterType;
        filter.frequency.value = cfg.frequency;
        filter.Q.value = cfg.q;

        const gain = ctx.createGain();
        const current = bandsRef.current[cfg.id];
        gain.gain.value = current.on ? current.gain : 0;

        sourceBus.connect(filter);
        filter.connect(gain);
        gain.connect(masterGain);
        createdNodes[cfg.id] = {filter, gain};
      });

      masterGain.connect(analyser);
      analyser.connect(ctx.destination);

      audioCtxRef.current = ctx;
      sourceBusRef.current = sourceBus;
      masterGainRef.current = masterGain;
      analyserRef.current = analyser;
      bandNodesRef.current = createdNodes;
    }

    const ctx = audioCtxRef.current;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
    return ctx;
  }, []);

  const ensureAudioElement = useCallback((): HTMLAudioElement | null => {
    if (typeof window === 'undefined') return null;
    if (!audioElRef.current) {
      const audio = new Audio();
      audio.loop = true;
      audio.preload = 'none';
      audio.crossOrigin = 'anonymous';
      audio.addEventListener('error', () => {
        setIsPlaying(false);
        setAudioError(
          'Could not stream this track through Web Audio. Try + Attach for local files.',
        );
      });
      audioElRef.current = audio;
    }
    return audioElRef.current;
  }, []);

  const playSoftSwitch = useCallback(
    (isOn: boolean) => {
      try {
        const ctx = ensureAudioGraph();
        if (!ctx) return;
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(isOn ? 240 : 170, now);
        osc.frequency.exponentialRampToValueAtTime(75, now + 0.04);
        gain.gain.setValueAtTime(0.14, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.05);
      } catch {
        // Ignore audio feedback errors on restricted devices
      }
    },
    [ensureAudioGraph],
  );

  const triggerSoftDemoStep = useCallback(() => {
    const ctx = audioCtxRef.current;
    const sourceBus = sourceBusRef.current;
    if (!ctx || !sourceBus) return;

    const now = ctx.currentTime;
    const step = demoStepRef.current % 8;

    // Soft warm sub kick (LOW)
    if (step === 0 || step === 3 || step === 4) {
      const kick = ctx.createOscillator();
      const kg = ctx.createGain();
      kick.type = 'sine';
      kick.frequency.setValueAtTime(92, now);
      kick.frequency.exponentialRampToValueAtTime(42, now + 0.22);
      kg.gain.setValueAtTime(0.001, now);
      kg.gain.linearRampToValueAtTime(0.65, now + 0.015);
      kg.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      kick.connect(kg);
      kg.connect(sourceBus);
      kick.start(now);
      kick.stop(now + 0.35);
    }

    // Lush warm Rhodes-like triangle pad chord (MID)
    if (step === 0 || step === 4) {
      const chord =
        step === 0
          ? [220.0, 261.63, 329.63, 392.0]
          : [196.0, 246.94, 293.66, 349.23];
      chord.forEach((freq) => {
        const osc = ctx.createOscillator();
        const lp = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now);
        lp.type = 'lowpass';
        lp.frequency.value = 1100;
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.09, now + 0.06);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.85);
        osc.connect(lp);
        lp.connect(g);
        g.connect(sourceBus);
        osc.start(now);
        osc.stop(now + 0.9);
      });
    }

    // Silky brushed shaker (HIGH)
    if (step % 2 === 1) {
      const bufSize = Math.max(1, Math.floor(ctx.sampleRate * 0.06));
      const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i += 1) data[i] = Math.random() * 2 - 1;
      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 4200;
      bp.Q.value = 1.2;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.001, now);
      ng.gain.linearRampToValueAtTime(0.11, now + 0.012);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      noise.connect(bp);
      bp.connect(ng);
      ng.connect(sourceBus);
      noise.start(now);
    }

    demoStepRef.current += 1;
  }, []);

  const stopPlayback = useCallback(() => {
    setIsPlaying(false);
    clearDemoTimer();
    if (audioElRef.current && !audioElRef.current.paused) {
      audioElRef.current.pause();
    }
  }, [clearDemoTimer]);

  const startPlayback = useCallback(
    (overrideMode?: string) => {
      const targetMode = overrideMode ?? sourceModeRef.current;
      const ctx = ensureAudioGraph();
      if (!ctx || !sourceBusRef.current) return;

      setAudioError(null);
      pauseGlobalPlayer();
      onPlaybackStart?.();
      setIsPlaying(true);

      if (targetMode === 'demo') {
        if (audioElRef.current && !audioElRef.current.paused) {
          audioElRef.current.pause();
        }
        clearDemoTimer();
        triggerSoftDemoStep();
        demoTimerRef.current = window.setInterval(triggerSoftDemoStep, 260);
        return;
      }

      clearDemoTimer();
      const audioEl = ensureAudioElement();
      if (!audioEl || !audioEl.src) {
        setIsPlaying(false);
        setAudioError('No audio source loaded yet.');
        return;
      }

      if (!mediaSourceRef.current) {
        try {
          mediaSourceRef.current = ctx.createMediaElementSource(audioEl);
          mediaSourceRef.current.connect(sourceBusRef.current);
        } catch {
          setIsPlaying(false);
          setAudioError('Could not connect Web Audio isolator to this stream.');
          return;
        }
      }

      void audioEl.play().catch(() => {
        setIsPlaying(false);
        setAudioError(
          'Browser blocked stream playback or CORS prevented frequency routing. Try + Attach for local files.',
        );
      });
    },
    [
      clearDemoTimer,
      ensureAudioElement,
      ensureAudioGraph,
      onPlaybackStart,
      pauseGlobalPlayer,
      triggerSoftDemoStep,
    ],
  );

  // Sync external source deletion cleanly back to demo mode
  useEffect(() => {
    if (sourceMode.startsWith('ext:')) {
      const extId = sourceMode.slice(4);
      const stillExists = sources.some((s) => s.id === extId);
      if (!stillExists) {
        stopPlayback();
        setSourceMode('demo');
        setTrackTitle('Soft Ambient Groove');
      }
    }
  }, [sources, sourceMode, stopPlayback]);

  // 3-band wave visualizer canvas loop (Lite Mode aware + clean rAF cancellation)
  useEffect(() => {
    const canvas = waveCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = CANVAS_W * dpr;
    canvas.height = CANVAS_H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    let phase = 0;
    let lastDrawTs = 0;
    const smoothEnergy = [0.08, 0.08, 0.08];
    let freqData: Uint8Array<ArrayBuffer> | null = null;
    let active = true;

    const draw = (ts: number) => {
      if (!active) return;
      rafIdRef.current = window.requestAnimationFrame(draw);

      const lite = isLiteModeRef.current;
      const minInterval = lite ? (isPlayingRef.current ? 80 : 180) : 0;
      if (minInterval > 0 && ts - lastDrawTs < minInterval) {
        return;
      }
      lastDrawTs = ts;

      ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

      const analyser = analyserRef.current;
      const playing = isPlayingRef.current;
      if (analyser && playing) {
        if (!freqData || freqData.length !== analyser.frequencyBinCount) {
          freqData = new Uint8Array(analyser.frequencyBinCount);
        }
        analyser.getByteFrequencyData(freqData);
      }

      const currentBands = bandsRef.current;
      const targets = [0.06, 0.06, 0.06];
      if (freqData && playing) {
        const avg = (start: number, end: number) => {
          let sum = 0;
          const clampedEnd = Math.min(end, freqData!.length);
          const count = Math.max(1, clampedEnd - start);
          for (let i = start; i < clampedEnd; i += 1) sum += freqData![i];
          return sum / count / 255;
        };
        targets[0] = Math.max(0.08, avg(0, 5) * currentBands.low.gain);
        targets[1] = Math.max(0.08, avg(5, 18) * currentBands.mid.gain);
        targets[2] = Math.max(0.08, avg(18, 42) * currentBands.high.gain);
      }

      const bandList = [currentBands.low, currentBands.mid, currentBands.high];
      for (let b = 0; b < 3; b += 1) {
        const goal = bandList[b].on ? targets[b] : 0.02;
        smoothEnergy[b] += (goal - smoothEnergy[b]) * (lite ? 0.28 : 0.14);
      }

      // Subtle center baseline
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, CANVAS_H / 2);
      ctx.lineTo(CANVAS_W, CANVAS_H / 2);
      ctx.stroke();

      BAND_CONFIGS.forEach((cfg, idx) => {
        const amp = smoothEnergy[idx] * (CANVAS_H * 0.44);
        const isBandOn = bandList[idx].on;

        ctx.save();
        ctx.beginPath();
        const stepX = lite ? 8 : 4;
        for (let x = 0; x <= CANVAS_W; x += stepX) {
          const envelope = Math.sin((x / CANVAS_W) * Math.PI);
          const y =
            CANVAS_H / 2 +
            Math.sin(x * cfg.waveFreq + phase * cfg.waveSpeed + cfg.waveOffset) *
              amp *
              envelope;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = isBandOn ? cfg.accent : 'rgba(255, 255, 255, 0.08)';
        ctx.lineWidth = isBandOn ? 2 : 1;
        if (isBandOn && !lite) {
          ctx.shadowColor = cfg.accent;
          ctx.shadowBlur = 10;
        }
        ctx.globalAlpha = isBandOn ? 0.9 : 0.35;
        ctx.stroke();
        ctx.restore();
      });

      phase += playing ? (lite ? 0.16 : 0.075) : lite ? 0.04 : 0.02;
    };

    rafIdRef.current = window.requestAnimationFrame(draw);
    return () => {
      active = false;
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, []);

  // Full Web Audio + timers + ObjectURL cleanup on unmount
  useEffect(() => {
    return () => {
      clearDemoTimer();
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      if (audioElRef.current) {
        try {
          audioElRef.current.pause();
          audioElRef.current.removeAttribute('src');
          audioElRef.current.load();
        } catch {
          // Ignore teardown errors
        }
      }
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
      try {
        mediaSourceRef.current?.disconnect();
        sourceBusRef.current?.disconnect();
        Object.values(bandNodesRef.current).forEach((node) => {
          node?.filter.disconnect();
          node?.gain.disconnect();
        });
        masterGainRef.current?.disconnect();
        analyserRef.current?.disconnect();
      } catch {
        // Ignore disconnect errors
      }
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        void audioCtxRef.current.close().catch(() => undefined);
      }
      audioCtxRef.current = null;
    };
  }, [clearDemoTimer]);

  const handleTogglePlay = () => {
    if (isPlaying) {
      stopPlayback();
    } else {
      startPlayback();
    }
  };

  const handleSelectDemo = () => {
    setAudioError(null);
    setSourceMode('demo');
    setTrackTitle('Soft Ambient Groove');
    if (isPlaying) {
      startPlayback('demo');
    }
  };

  const handleSelectExternalSource = (src: IsolatorTrackSource) => {
    const resolved = resolvePlayableAudioUrl(src.url);
    if (!resolved) {
      setAudioError('This track URL cannot be streamed in the isolator.');
      return;
    }
    const audioEl = ensureAudioElement();
    if (!audioEl) return;

    setAudioError(null);
    audioEl.crossOrigin = 'anonymous';
    audioEl.src = resolved;
    const nextMode = `ext:${src.id}`;
    setSourceMode(nextMode);
    setTrackTitle(src.title || src.label);
    startPlayback(nextMode);
  };

  const loadAudioFile = (file: File) => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    const objectUrl = URL.createObjectURL(file);
    objectUrlRef.current = objectUrl;

    const audioEl = ensureAudioElement();
    if (!audioEl) return;

    setAudioError(null);
    audioEl.crossOrigin = 'anonymous';
    audioEl.src = objectUrl;
    setSourceMode('file');
    setAttachedFileTitle(file.name);
    setTrackTitle(file.name);
    startPlayback('file');
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      loadAudioFile(file);
    }
    e.target.value = '';
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!isDragOver) setIsDragOver(true);
  };

  const handleDragLeave = () => {
    setIsDragOver(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file && (file.type.startsWith('audio/') || /\.(mp3|wav|m4a|aac|ogg|flac|opus)$/i.test(file.name))) {
      loadAudioFile(file);
    }
  };

  const handleToggleBand = (id: BandId) => {
    const nextOn = !bands[id].on;
    const nextState: BandState = {...bands[id], on: nextOn};
    setBands((prev) => ({...prev, [id]: nextState}));
    syncBandGain(id, nextState);
    playSoftSwitch(nextOn);
  };

  const handleBandGainChange = (id: BandId, value: number) => {
    const nextState: BandState = {...bands[id], gain: value};
    setBands((prev) => ({...prev, [id]: nextState}));
    syncBandGain(id, nextState);
  };

  const allOn = BAND_CONFIGS.every((cfg) => bands[cfg.id].on);

  const handleToggleAllBands = () => {
    const targetOn = !allOn;
    const nextBands: Record<BandId, BandState> = {
      low: {...bands.low, on: targetOn},
      mid: {...bands.mid, on: targetOn},
      high: {...bands.high, on: targetOn},
    };
    setBands(nextBands);
    BAND_CONFIGS.forEach((cfg) => syncBandGain(cfg.id, nextBands[cfg.id]));
    playSoftSwitch(targetOn);
  };

  const handleMasterVolumeChange = (value: number) => {
    setMasterVolume(value);
    const ctx = audioCtxRef.current;
    const masterGain = masterGainRef.current;
    if (ctx && masterGain) {
      masterGain.gain.setTargetAtTime(value, ctx.currentTime, 0.03);
    }
  };

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`aftloz-card relative flex w-full select-none flex-col gap-3.5 rounded-2xl border p-3.5 transition-colors sm:p-4 ${
        isDragOver
          ? 'border-sky-400/70 ring-2 ring-sky-400/20'
          : 'border-zinc-200/80 dark:border-white/[0.08]'
      } ${className}`}
    >
      {/* Top Dark Studio Audio Stage */}
      <div className="relative overflow-hidden rounded-xl border border-zinc-800/80 bg-[#0b0c11] px-3.5 pb-2.5 pt-3 text-zinc-100">
        <div className="relative z-10 mb-2.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <button
              type="button"
              onClick={handleTogglePlay}
              aria-label={isPlaying ? 'Pause isolator audio' : 'Play isolator audio'}
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-transform active:scale-95 ${
                isPlaying
                  ? 'border-white bg-zinc-50 text-zinc-950'
                  : 'border-white/15 bg-white/[0.06] text-zinc-100 hover:bg-white/[0.12]'
              }`}
            >
              {isPlaying ? (
                <Pause className="h-3.5 w-3.5 fill-current" />
              ) : (
                <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />
              )}
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <Sliders className="h-3 w-3 shrink-0 text-[var(--aftloz-accent)]" />
                <span className="text-[10px] font-semibold uppercase tracking-[0.06em] text-zinc-400">
                  {subtitle}
                </span>
              </div>
              <p className="truncate text-xs font-bold tracking-tight text-zinc-100 sm:text-[13px]">
                {trackTitle}
              </p>
            </div>
          </div>

          {/* Source Pills: Demo, Optional Track Sources, + Attach */}
          <div className="flex max-w-full flex-wrap items-center gap-1 rounded-full border border-white/[0.08] bg-white/[0.04] p-0.5">
            <button
              type="button"
              onClick={handleSelectDemo}
              className={`h-6 rounded-full px-2.5 text-[11px] font-semibold transition-colors ${
                sourceMode === 'demo'
                  ? 'bg-white/[0.14] text-white'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              Demo
            </button>

            {sources.map((src) => {
              const isSelected = sourceMode === `ext:${src.id}`;
              return (
                <button
                  key={src.id}
                  type="button"
                  onClick={() => handleSelectExternalSource(src)}
                  title={src.title}
                  className={`h-6 max-w-[110px] truncate rounded-full px-2.5 text-[11px] font-semibold transition-colors ${
                    isSelected
                      ? 'bg-[var(--aftloz-accent)] text-[var(--aftloz-accent-contrast)]'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {src.label}
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title={attachedFileTitle ? `Attached: ${attachedFileTitle}` : 'Attach local audio file'}
              className={`inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold transition-colors ${
                sourceMode === 'file'
                  ? 'bg-white/[0.14] text-white'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Upload className="h-3 w-3" />
              <span>Attach</span>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac,.opus"
              onChange={handleFileChange}
              className="hidden"
            />
          </div>
        </div>

        <canvas
          ref={waveCanvasRef}
          width={CANVAS_W}
          height={CANVAS_H}
          className="block h-[54px] w-full rounded-lg"
        />

        {audioError ? (
          <div className="mt-2 flex items-center gap-1.5 rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-medium text-rose-300">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            <span>{audioError}</span>
          </div>
        ) : null}
      </div>

      {/* 3 Switch Bays */}
      <div className="grid grid-cols-1 gap-2.5 min-[400px]:grid-cols-3 sm:gap-3">
        {BAND_CONFIGS.map((cfg) => {
          const band = bands[cfg.id];
          const fillPct = Math.min(100, Math.max(0, (band.gain / 1.6) * 100));
          const plateId = `plate-${uid}-${cfg.id}`;
          const nutId = `nut-${uid}-${cfg.id}`;
          const ringId = `ring-${uid}-${cfg.id}`;
          const bayStyle = {
            borderColor: band.on ? cfg.accentBorder : undefined,
            boxShadow:
              band.on && !isLiteMode ? `0 8px 26px ${cfg.accentGlow}` : undefined,
          } as CSSProperties;

          return (
            <div
              key={cfg.id}
              style={bayStyle}
              className={`flex flex-col items-center gap-2.5 rounded-2xl border px-3 py-3 transition-[border-color,background-color,box-shadow] duration-200 ${
                band.on
                  ? 'bg-[#14151c] text-zinc-100'
                  : 'border-white/[0.06] bg-[#0f1016] text-zinc-400'
              }`}
            >
              {/* Bay Header */}
              <div className="flex w-full items-center justify-between px-0.5">
                <div className="flex flex-col">
                  <span className="text-xs font-bold tracking-wider text-zinc-200">
                    {cfg.label}
                  </span>
                  <span className="text-[10px] font-medium text-zinc-500">
                    {cfg.range}
                  </span>
                </div>
                <span
                  aria-hidden="true"
                  style={{
                    backgroundColor: band.on ? cfg.accent : 'rgba(255,255,255,0.12)',
                    boxShadow:
                      band.on && !isLiteMode ? `0 0 10px ${cfg.accent}` : undefined,
                  }}
                  className="h-2 w-2 rounded-full transition-colors duration-200"
                />
              </div>

              {/* 3D Hardware Toggle Switch */}
              <button
                type="button"
                role="switch"
                aria-checked={band.on}
                aria-label={`${cfg.label} Band (${cfg.range})`}
                onClick={() => handleToggleBand(cfg.id)}
                className="aftloz-touch group relative flex h-[126px] w-[80px] cursor-pointer items-center justify-center border-0 bg-transparent p-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--aftloz-accent)] sm:h-[152px] sm:w-[96px]"
              >
                <div className="relative h-[152px] w-[96px] shrink-0 origin-center scale-[0.83] transition-transform duration-150 group-hover:-translate-y-0.5 group-active:scale-[0.80] sm:scale-100 sm:group-active:scale-[0.97]">
                  <svg
                    viewBox="0 0 144 232"
                    xmlns="http://www.w3.org/2000/svg"
                    className={`block h-full w-full ${
                      isLiteMode
                        ? ''
                        : 'drop-shadow-[0_10px_18px_rgba(0,0,0,0.45)]'
                    }`}
                  >
                    <defs>
                      <linearGradient id={plateId} x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0%" stopColor="#e5e7eb" />
                        <stop offset="50%" stopColor="#c4c8d1" />
                        <stop offset="100%" stopColor="#9ca3af" />
                      </linearGradient>
                      <linearGradient id={nutId} x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0%" stopColor="#f3f4f6" />
                        <stop offset="50%" stopColor="#b4b9c3" />
                        <stop offset="100%" stopColor="#808591" />
                      </linearGradient>
                      <radialGradient id={ringId} cx="45%" cy="40%" r="60%">
                        <stop offset="0%" stopColor="#ffffff" />
                        <stop offset="55%" stopColor="#aeb3bd" />
                        <stop offset="86%" stopColor="#5a5f69" />
                        <stop offset="100%" stopColor="#cfd3db" />
                      </radialGradient>
                    </defs>
                    <path
                      d="M 32 34 C 32 14, 112 14, 112 34 L 112 66 A 63 63 0 0 1 112 166 L 112 198 C 112 218, 32 218, 32 198 L 32 166 A 63 63 0 0 1 32 66 Z"
                      fill={`url(#${plateId})`}
                      stroke="#6b7280"
                      strokeWidth="1.2"
                    />
                    <path
                      d="M 36 35 C 36 18, 108 18, 108 35 L 108 69 L 101 73 A 55 55 0 0 0 43 73 L 36 69 Z"
                      fill="#be123c"
                      className={`transition-opacity duration-200 ${
                        band.on ? 'opacity-100 brightness-105' : 'opacity-55'
                      }`}
                    />
                    <text
                      x="72"
                      y="51"
                      textAnchor="middle"
                      fill="#f8fafc"
                      fontFamily="Inter, sans-serif"
                      fontWeight="800"
                      fontSize="22"
                      letterSpacing="1.5"
                    >
                      ON
                    </text>
                    <path
                      d="M 36 197 C 36 214, 108 214, 108 197 L 108 163 L 101 159 A 55 55 0 0 1 43 159 L 36 163 Z"
                      fill="#1e2026"
                    />
                    <text
                      x="72"
                      y="197"
                      textAnchor="middle"
                      fill="#d4d4d8"
                      fontFamily="Inter, sans-serif"
                      fontWeight="800"
                      fontSize="21"
                      letterSpacing="1.5"
                    >
                      OFF
                    </text>
                    <polygon
                      points="72,72 110,94 110,138 72,160 34,138 34,94"
                      fill={`url(#${nutId})`}
                      stroke="#717682"
                      strokeWidth="1.2"
                    />
                    <circle
                      cx="72"
                      cy="116"
                      r="31"
                      fill={`url(#${ringId})`}
                      stroke="#525866"
                      strokeWidth="1"
                    />
                    <circle
                      cx="72"
                      cy="116"
                      r="24"
                      fill="#d1d5db"
                      stroke="#4b5563"
                      strokeWidth="1.2"
                    />
                    <circle
                      cx="72"
                      cy="116"
                      r="18"
                      fill="#2b2f38"
                      stroke="#111827"
                      strokeWidth="1.2"
                    />
                    <circle cx="72" cy="116" r="11" fill="#090a0d" />
                  </svg>

                  {/* 3D Vertical Metallic Lever */}
                  <div className="pointer-events-none absolute left-1/2 top-1/2 h-[98px] w-8 -translate-x-1/2 -translate-y-1/2">
                    <div
                      className={`absolute left-1/2 top-1/2 h-[38px] w-[18px] rounded-[9px] bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,0.48)_0%,rgba(0,0,0,0)_76%)] transition-[transform,opacity] duration-200 ${
                        band.on
                          ? '[transform:translate(-50%,calc(-100%-2px))_scaleY(0.84)] opacity-65'
                          : '[transform:translate(-50%,4px)_scaleY(1)] opacity-85'
                      }`}
                    />
                    <div
                      className={`absolute left-1/2 top-1/2 h-8 w-[13px] rounded-[7px] bg-[linear-gradient(90deg,#71717a_0%,#e4e4e7_28%,#ffffff_46%,#a1a1aa_70%,#52525b_92%,#d4d4d8_100%)] shadow-[inset_0_1px_2px_rgba(255,255,255,0.85),0_4px_10px_rgba(0,0,0,0.4)] transition-transform duration-200 ${
                        band.on
                          ? '[transform:translate(-50%,calc(-100%+5px))]'
                          : '[transform:translate(-50%,-5px)]'
                      }`}
                    />
                    <div
                      className={`absolute left-1/2 top-1/2 h-5 w-5 rounded-full bg-[radial-gradient(circle_at_36%_30%,#ffffff_0%,#f4f4f5_28%,#a1a1aa_62%,#52525b_90%,#71717a_100%)] shadow-[inset_0_-2px_4px_rgba(0,0,0,0.35),0_4px_10px_rgba(0,0,0,0.45)] transition-transform duration-200 ${
                        band.on
                          ? '[transform:translate(-50%,calc(-50%-25px))]'
                          : '[transform:translate(-50%,calc(-50%+26px))]'
                      }`}
                    />
                  </div>
                </div>
              </button>

              {/* Level Pill Slider */}
              <div className="flex w-full flex-col gap-1.5 pt-0.5">
                <div className="flex items-center justify-between font-mono text-[10px] font-semibold tabular-nums">
                  <span className="text-zinc-500">Level</span>
                  <span
                    style={{color: band.on ? cfg.accent : '#71717a'}}
                    className="transition-colors duration-200"
                  >
                    {band.on ? `${Math.round(band.gain * 100)}%` : 'Muted'}
                  </span>
                </div>
                <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                  <div
                    style={{
                      width: `${fillPct}%`,
                      backgroundColor: band.on ? cfg.accent : '#3f3f46',
                      boxShadow:
                        band.on && !isLiteMode ? `0 0 8px ${cfg.accent}` : undefined,
                    }}
                    className="pointer-events-none absolute inset-y-0 left-0 rounded-full transition-[background-color] duration-200"
                  />
                  <input
                    type="range"
                    aria-label={`${cfg.label} band level`}
                    min={0}
                    max={1.6}
                    step={0.02}
                    value={band.gain}
                    onChange={(e) =>
                      handleBandGainChange(cfg.id, parseFloat(e.target.value))
                    }
                    className="absolute -inset-y-1.5 inset-x-0 h-[18px] w-full cursor-pointer opacity-0"
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Footer: Master Volume + Kill All / All ON */}
      <div className="flex items-center justify-between gap-3.5 px-1 pt-0.5">
        <div className="flex flex-1 items-center gap-2.5">
          <Volume2 className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
          <span className="text-[10px] font-semibold uppercase tracking-[0.06em] text-zinc-500 dark:text-zinc-400">
            Master
          </span>
          <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-200 dark:bg-white/[0.08]">
            <div
              style={{width: `${masterVolume * 100}%`}}
              className="pointer-events-none absolute inset-y-0 left-0 rounded-full bg-zinc-800 dark:bg-zinc-200"
            />
            <input
              type="range"
              aria-label="Isolator master volume"
              min={0}
              max={1}
              step={0.01}
              value={masterVolume}
              onChange={(e) => handleMasterVolumeChange(parseFloat(e.target.value))}
              className="absolute -inset-y-1.5 inset-x-0 h-[18px] w-full cursor-pointer opacity-0"
            />
          </div>
          <span className="w-8 text-right font-mono text-[10px] font-semibold tabular-nums text-zinc-500 dark:text-zinc-400">
            {Math.round(masterVolume * 100)}%
          </span>
        </div>

        <button
          type="button"
          onClick={handleToggleAllBands}
          className="h-8 shrink-0 rounded-full border border-zinc-300/80 bg-zinc-100 px-3.5 text-[11px] font-bold text-zinc-800 transition-colors hover:bg-zinc-200 dark:border-white/[0.1] dark:bg-white/[0.06] dark:text-zinc-200 dark:hover:bg-white/[0.12]"
        >
          {allOn ? 'Kill All' : 'All ON'}
        </button>
      </div>
    </div>
  );
}
