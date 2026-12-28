import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {recordTrackPlayOncePerSession} from '../lib/playCounter';
import {klipyAnalytics} from '../services/klipyService';
import type {MediaType} from '../types/database';

const AUDIO_PREFS_KEY = 'aftloz_audio_prefs';

interface AudioPreferences {
  defaultVolume: number; // 0..1
  autoPlayNext: boolean;
  isLooping: boolean;
}

export interface ActiveTrackMeta {
  id: string;
  title: string;
  author: string;
  mediaType: MediaType;
  audioUrl?: string;
  coverUrl?: string | null;
  coverTheme?: string | null;
  durationSeconds?: number | null;
}

interface AudioPlayerContextValue {
  activeTrackId: string | null;
  activeTrackMeta: ActiveTrackMeta | null;
  activeEmbedId: string | null;
  isPlaying: boolean;
  isLooping: boolean;
  currentTime: number;
  duration: number;
  defaultVolume: number;
  autoPlayNext: boolean;
  setDefaultVolume: (volume: number) => void;
  setAutoPlayNext: (enabled: boolean) => void;
  toggleLoop: () => void;
  setTrackOrder: (trackIds: string[]) => void;
  registerAudio: (
    trackId: string,
    element: HTMLMediaElement | null,
    meta?: ActiveTrackMeta,
  ) => void;
  updateTrackMeta: (trackId: string, meta: ActiveTrackMeta) => void;
  requestPlay: (
    trackId: string,
    meta?: ActiveTrackMeta,
    startTimeSeconds?: number,
  ) => void;
  notifyPaused: (trackId: string) => void;
  handleTrackEnded: (trackId: string) => void;
  seekTo: (seconds: number) => void;
  getLiveCurrentTime: (trackId?: string) => number;
  togglePlayPause: () => void;
  playNext: () => void;
  playPrevious: () => void;
  pauseAll: () => void;
  requestEmbedPlay: (trackId: string) => void;
  clearActiveEmbed: (trackId?: string) => void;
}

const AudioPlayerContext = createContext<AudioPlayerContextValue | null>(null);

function loadAudioPrefs(): AudioPreferences {
  try {
    const raw = window.localStorage.getItem(AUDIO_PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AudioPreferences>;
      return {
        defaultVolume:
          typeof parsed.defaultVolume === 'number' &&
          Number.isFinite(parsed.defaultVolume)
            ? Math.min(1, Math.max(0, parsed.defaultVolume))
            : 0.85,
        autoPlayNext: Boolean(parsed.autoPlayNext),
        isLooping: Boolean(parsed.isLooping),
      };
    }
  } catch {
    // Ignore storage read errors
  }
  return {defaultVolume: 0.85, autoPlayNext: false, isLooping: false};
}

export function AudioPlayerProvider({children}: {children: ReactNode}) {
  const [prefs, setPrefs] = useState<AudioPreferences>(loadAudioPrefs);
  const [activeTrackId, setActiveTrackId] = useState<string | null>(null);
  const [activeEmbedId, setActiveEmbedId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [metaVersion, setMetaVersion] = useState(0);

  const singletonAudioRef = useRef<HTMLAudioElement | null>(null);
  const currentAudioSrcRef = useRef<string>('');
  const pendingSeekRef = useRef<number | null>(null);
  const mediaRegistryRef = useRef<Map<string, HTMLMediaElement>>(new Map());
  const metaRegistryRef = useRef<Map<string, ActiveTrackMeta>>(new Map());
  const trackOrderRef = useRef<string[]>([]);

  const activeTrackIdRef = useRef<string | null>(activeTrackId);
  activeTrackIdRef.current = activeTrackId;
  const prefsRef = useRef<AudioPreferences>(prefs);
  prefsRef.current = prefs;

  const getSingletonAudio = useCallback((): HTMLAudioElement | null => {
    if (typeof window === 'undefined') return null;
    if (!singletonAudioRef.current) {
      const audio = new Audio();
      audio.preload = 'none';
      audio.crossOrigin = 'anonymous';
      audio.volume = prefsRef.current.defaultVolume;
      singletonAudioRef.current = audio;
    }
    return singletonAudioRef.current;
  }, []);

  // Smart anti-spam play counter: count at most once per session after 3+ seconds of real playback.
  useEffect(() => {
    if (!activeTrackId || !isPlaying) return;
    const timer = window.setTimeout(() => {
      void recordTrackPlayOncePerSession(activeTrackId);
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [activeTrackId, isPlaying]);

  useEffect(() => {
    try {
      window.localStorage.setItem(AUDIO_PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // Ignore storage write errors
    }
    if (singletonAudioRef.current) {
      try {
        singletonAudioRef.current.volume = prefs.defaultVolume;
      } catch {
        // Ignore read-only iOS volume errors
      }
    }
    mediaRegistryRef.current.forEach((media) => {
      try {
        media.volume = prefs.defaultVolume;
      } catch {
        // Ignore
      }
    });
  }, [prefs]);

  const pauseVideosExcept = useCallback((exceptTrackId?: string) => {
    mediaRegistryRef.current.forEach((media, id) => {
      if (id !== exceptTrackId && !media.paused) {
        media.pause();
      }
    });
  }, []);

  const pauseSingletonAudio = useCallback(() => {
    const audio = singletonAudioRef.current;
    if (audio && !audio.paused) {
      audio.pause();
    }
  }, []);

  const setDefaultVolume = useCallback((volume: number) => {
    const clamped = Math.min(1, Math.max(0, volume));
    setPrefs((prev) => ({...prev, defaultVolume: clamped}));
  }, []);

  const setAutoPlayNext = useCallback((enabled: boolean) => {
    setPrefs((prev) => ({...prev, autoPlayNext: enabled}));
  }, []);

  const toggleLoop = useCallback(() => {
    setPrefs((prev) => ({...prev, isLooping: !prev.isLooping}));
  }, []);

  const setTrackOrder = useCallback((trackIds: string[]) => {
    trackOrderRef.current = trackIds;
  }, []);

  const updateTrackMeta = useCallback((trackId: string, meta: ActiveTrackMeta) => {
    const prev = metaRegistryRef.current.get(trackId);
    const merged: ActiveTrackMeta = prev ? {...prev, ...meta} : meta;
    if (
      prev &&
      prev.title === merged.title &&
      prev.author === merged.author &&
      prev.mediaType === merged.mediaType &&
      prev.audioUrl === merged.audioUrl &&
      prev.coverUrl === merged.coverUrl &&
      prev.coverTheme === merged.coverTheme &&
      prev.durationSeconds === merged.durationSeconds
    ) {
      return;
    }
    metaRegistryRef.current.set(trackId, merged);
    setMetaVersion((v) => v + 1);
  }, []);

  const registerAudio = useCallback(
    (trackId: string, element: HTMLMediaElement | null, meta?: ActiveTrackMeta) => {
      if (meta) {
        metaRegistryRef.current.set(trackId, meta);
      }
      if (element) {
        try {
          element.volume = prefsRef.current.defaultVolume;
        } catch {
          // Ignore
        }
        mediaRegistryRef.current.set(trackId, element);
      } else if (!element && mediaRegistryRef.current.has(trackId)) {
        mediaRegistryRef.current.delete(trackId);
      }
    },
    [],
  );

  const pauseAll = useCallback(() => {
    pendingSeekRef.current = null;
    pauseSingletonAudio();
    if (singletonAudioRef.current) {
      singletonAudioRef.current.currentTime = 0;
    }
    mediaRegistryRef.current.forEach((media) => {
      if (!media.paused) media.pause();
    });
    setActiveEmbedId(null);
    setActiveTrackId(null);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
  }, [pauseSingletonAudio]);

  const requestEmbedPlay = useCallback(
    (trackId: string) => {
      pendingSeekRef.current = null;
      pauseSingletonAudio();
      mediaRegistryRef.current.forEach((media) => {
        if (!media.paused) media.pause();
      });
      setActiveTrackId(null);
      setIsPlaying(false);
      setActiveEmbedId(trackId);
    },
    [pauseSingletonAudio],
  );

  const clearActiveEmbed = useCallback((trackId?: string) => {
    setActiveEmbedId((curr) => (!trackId || curr === trackId ? null : curr));
  }, []);

  const requestPlay = useCallback(
    (trackId: string, meta?: ActiveTrackMeta, startTimeSeconds?: number) => {
      setActiveEmbedId(null);
      const mergedMeta = meta
        ? {...(metaRegistryRef.current.get(trackId) ?? {}), ...meta}
        : metaRegistryRef.current.get(trackId);

      if (mergedMeta) {
        metaRegistryRef.current.set(trackId, mergedMeta);
      }

      const registeredVideo = mediaRegistryRef.current.get(trackId);

      if (registeredVideo) {
        pauseSingletonAudio();
        pauseVideosExcept(trackId);
        try {
          registeredVideo.volume = prefsRef.current.defaultVolume;
        } catch {
          // Ignore
        }
        if (typeof startTimeSeconds === 'number' && Number.isFinite(startTimeSeconds)) {
          registeredVideo.currentTime = Math.max(0, startTimeSeconds);
          setCurrentTime(registeredVideo.currentTime);
        }
        if (Number.isFinite(registeredVideo.duration) && registeredVideo.duration > 0) {
          setDuration(registeredVideo.duration);
        } else if (mergedMeta?.durationSeconds && mergedMeta.durationSeconds > 0) {
          setDuration(mergedMeta.durationSeconds);
        }
        if (activeTrackIdRef.current !== trackId) {
          klipyAnalytics.trackEngagement('track_play', {
            trackId,
            mediaType: mergedMeta?.mediaType ?? 'audio',
          });
        }
        setActiveTrackId(trackId);
        setIsPlaying(true);
        setMetaVersion((v) => v + 1);
        return;
      }

      const audioUrl = mergedMeta?.audioUrl;
      const audio = getSingletonAudio();
      if (!audio || !audioUrl) {
        return;
      }

      pauseVideosExcept();
      try {
        audio.volume = prefsRef.current.defaultVolume;
      } catch {
        // Ignore
      }

      const requestedSeek =
        typeof startTimeSeconds === 'number' && Number.isFinite(startTimeSeconds)
          ? Math.max(0, startTimeSeconds)
          : null;

      const isSameActive = activeTrackIdRef.current === trackId && currentAudioSrcRef.current === audioUrl;
      if (!isSameActive) {
        if (currentAudioSrcRef.current !== audioUrl) {
          audio.src = audioUrl;
          currentAudioSrcRef.current = audioUrl;
        }
        const initialSeek = requestedSeek ?? 0;
        if (requestedSeek !== null && requestedSeek > 0) {
          pendingSeekRef.current = initialSeek;
          if (audio.readyState >= 1) {
            try {
              const maxDur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0;
              audio.currentTime = maxDur > 0 ? Math.min(initialSeek, maxDur) : initialSeek;
            } catch {
              // Deferred to loadedmetadata/canplay
            }
          }
        } else {
          pendingSeekRef.current = null;
          try {
            audio.currentTime = 0;
          } catch {
            // Ignore
          }
        }
        setCurrentTime(initialSeek);
        setDuration(mergedMeta.durationSeconds && mergedMeta.durationSeconds > 0 ? mergedMeta.durationSeconds : 0);
      } else if (requestedSeek !== null) {
        if (audio.readyState >= 1) {
          pendingSeekRef.current = null;
          const maxDur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0;
          const clamped = maxDur > 0 ? Math.min(requestedSeek, maxDur) : requestedSeek;
          audio.currentTime = clamped;
          setCurrentTime(clamped);
        } else {
          pendingSeekRef.current = requestedSeek;
          setCurrentTime(requestedSeek);
        }
      }

      if (activeTrackIdRef.current !== trackId) {
        klipyAnalytics.trackEngagement('track_play', {
          trackId,
          mediaType: mergedMeta?.mediaType ?? 'audio',
        });
      }
      setActiveTrackId(trackId);
      setIsPlaying(true);
      setMetaVersion((v) => v + 1);
      void audio.play().catch(() => {
        setIsPlaying(false);
      });
    },
    [getSingletonAudio, pauseSingletonAudio, pauseVideosExcept],
  );

  const notifyPaused = useCallback((trackId: string) => {
    setActiveTrackId((current) => {
      if (current === trackId) {
        setIsPlaying(false);
      }
      return current;
    });
  }, []);

  const playByOffset = useCallback(
    (delta: 1 | -1) => {
      const order = trackOrderRef.current;
      if (order.length === 0) return;
      const idx = activeTrackIdRef.current ? order.indexOf(activeTrackIdRef.current) : -1;
      const start = idx === -1 ? (delta > 0 ? 0 : order.length - 1) : idx + delta;
      for (let step = 0; step < order.length; step++) {
        const candidateIdx = (start + delta * step + order.length) % order.length;
        const nextId = order[candidateIdx];
        const nextVideo = mediaRegistryRef.current.get(nextId);
        const nextMeta = metaRegistryRef.current.get(nextId);
        if (nextVideo) {
          const deferredSrc = nextVideo.getAttribute('data-deferred-src');
          if (!nextVideo.getAttribute('src') && deferredSrc) {
            nextVideo.src = deferredSrc;
          }
          nextVideo.currentTime = 0;
          requestPlay(nextId, nextMeta, 0);
          void nextVideo.play().catch(() => {
            setIsPlaying(false);
          });
          return;
        }
        if (nextMeta?.audioUrl) {
          requestPlay(nextId, nextMeta, 0);
          return;
        }
      }
    },
    [requestPlay],
  );

  const handleTrackEnded = useCallback(
    (trackId: string) => {
      if (prefsRef.current.isLooping) {
        const videoEl = mediaRegistryRef.current.get(trackId);
        if (videoEl) {
          videoEl.currentTime = 0;
          setCurrentTime(0);
          void videoEl.play().catch(() => setIsPlaying(false));
          return;
        }
        const audio = singletonAudioRef.current;
        if (audio && activeTrackIdRef.current === trackId) {
          audio.currentTime = 0;
          setCurrentTime(0);
          void audio.play().catch(() => setIsPlaying(false));
          return;
        }
      }

      setIsPlaying(false);
      if (!prefsRef.current.autoPlayNext) {
        setActiveTrackId((current) => (current === trackId ? null : current));
        return;
      }

      const order = trackOrderRef.current;
      const idx = order.indexOf(trackId);
      if (idx === -1) {
        setActiveTrackId(null);
        return;
      }

      for (let i = idx + 1; i < order.length; i += 1) {
        const nextId = order[i];
        const nextVideo = mediaRegistryRef.current.get(nextId);
        const nextMeta = metaRegistryRef.current.get(nextId);
        if (nextVideo) {
          const deferredSrc = nextVideo.getAttribute('data-deferred-src');
          if (!nextVideo.getAttribute('src') && deferredSrc) {
            nextVideo.src = deferredSrc;
          }
          nextVideo.currentTime = 0;
          requestPlay(nextId, nextMeta, 0);
          void nextVideo.play().catch(() => {
            setActiveTrackId(null);
            setIsPlaying(false);
          });
          return;
        }
        if (nextMeta?.audioUrl) {
          requestPlay(nextId, nextMeta, 0);
          return;
        }
      }
      setActiveTrackId(null);
    },
    [requestPlay],
  );

  // Attach listeners to the single persistent audio element
  useEffect(() => {
    const audio = getSingletonAudio();
    if (!audio) return;

    const applyPendingSeek = () => {
      if (pendingSeekRef.current === null) return;
      const maxDur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0;
      const target =
        maxDur > 0 ? Math.min(pendingSeekRef.current, Math.max(0, maxDur - 0.05)) : pendingSeekRef.current;
      try {
        audio.currentTime = target;
        setCurrentTime(target);
        pendingSeekRef.current = null;
      } catch {
        // Keep pending until canplay
      }
    };

    const onTimeUpdate = () => {
      if (!activeTrackIdRef.current) return;
      if (mediaRegistryRef.current.has(activeTrackIdRef.current)) return;
      if (pendingSeekRef.current !== null) return;
      setCurrentTime(Number.isFinite(audio.currentTime) ? audio.currentTime : 0);
    };

    const onLoadedMetadata = () => {
      if (!activeTrackIdRef.current) return;
      if (mediaRegistryRef.current.has(activeTrackIdRef.current)) return;
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      }
      applyPendingSeek();
    };

    const onCanPlay = () => {
      if (!activeTrackIdRef.current) return;
      if (mediaRegistryRef.current.has(activeTrackIdRef.current)) return;
      applyPendingSeek();
    };

    const onPlay = () => {
      if (!activeTrackIdRef.current) return;
      if (mediaRegistryRef.current.has(activeTrackIdRef.current)) return;
      setIsPlaying(true);
    };

    const onPause = () => {
      if (!activeTrackIdRef.current) return;
      if (mediaRegistryRef.current.has(activeTrackIdRef.current)) return;
      if (!audio.ended) {
        setIsPlaying(false);
      }
    };

    const onEnded = () => {
      const currentId = activeTrackIdRef.current;
      if (!currentId || mediaRegistryRef.current.has(currentId)) return;
      handleTrackEnded(currentId);
    };

    const onError = () => {
      const currentId = activeTrackIdRef.current;
      if (!currentId || mediaRegistryRef.current.has(currentId)) return;
      pendingSeekRef.current = null;
      setIsPlaying(false);
    };

    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('loadedmetadata', onLoadedMetadata);
    audio.addEventListener('canplay', onCanPlay);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('error', onError);

    return () => {
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('loadedmetadata', onLoadedMetadata);
      audio.removeEventListener('canplay', onCanPlay);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('error', onError);
    };
  }, [getSingletonAudio, handleTrackEnded]);

  // Attach listeners when active track is a registered <video> element
  useEffect(() => {
    if (!activeTrackId) {
      setIsPlaying(false);
      return;
    }
    const video = mediaRegistryRef.current.get(activeTrackId);
    if (!video) return;

    const syncState = () => {
      setCurrentTime(Number.isFinite(video.currentTime) ? video.currentTime : 0);
      if (Number.isFinite(video.duration) && video.duration > 0) {
        setDuration(video.duration);
      } else {
        const metaDur = metaRegistryRef.current.get(activeTrackId)?.durationSeconds;
        if (metaDur && metaDur > 0) setDuration(metaDur);
      }
      setIsPlaying(!video.paused && !video.ended);
    };

    syncState();
    video.addEventListener('timeupdate', syncState);
    video.addEventListener('loadedmetadata', syncState);
    video.addEventListener('play', syncState);
    video.addEventListener('pause', syncState);
    return () => {
      video.removeEventListener('timeupdate', syncState);
      video.removeEventListener('loadedmetadata', syncState);
      video.removeEventListener('play', syncState);
      video.removeEventListener('pause', syncState);
    };
  }, [activeTrackId, metaVersion]);

  const seekTo = useCallback(
    (seconds: number) => {
      if (!activeTrackId) return;
      const video = mediaRegistryRef.current.get(activeTrackId);
      if (video) {
        const clamped = Math.max(0, Math.min(seconds, video.duration || duration || seconds));
        video.currentTime = clamped;
        setCurrentTime(clamped);
        return;
      }
      const audio = singletonAudioRef.current;
      if (!audio) return;
      const maxDur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : duration;
      const clamped = Math.max(0, maxDur > 0 ? Math.min(seconds, maxDur) : seconds);
      if (audio.readyState < 1) {
        pendingSeekRef.current = clamped;
      } else {
        pendingSeekRef.current = null;
        audio.currentTime = clamped;
      }
      setCurrentTime(clamped);
    },
    [activeTrackId, duration],
  );

  const getLiveCurrentTime = useCallback((trackId?: string): number => {
    const activeId = activeTrackIdRef.current;
    if (!activeId) return 0;
    if (trackId && activeId !== trackId) return 0;
    const video = mediaRegistryRef.current.get(activeId);
    if (video) {
      return Number.isFinite(video.currentTime) ? video.currentTime : 0;
    }
    const audio = singletonAudioRef.current;
    if (audio) {
      return Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
    }
    return 0;
  }, []);

  const togglePlayPause = useCallback(() => {
    if (!activeTrackId) return;
    const video = mediaRegistryRef.current.get(activeTrackId);
    if (video) {
      if (video.paused) {
        try {
          video.volume = prefsRef.current.defaultVolume;
        } catch {
          // Ignore
        }
        setIsPlaying(true);
        void video.play().catch(() => setIsPlaying(false));
      } else {
        video.pause();
        setIsPlaying(false);
      }
      return;
    }

    const audio = singletonAudioRef.current;
    const meta = metaRegistryRef.current.get(activeTrackId);
    if (!audio) return;

    if (!currentAudioSrcRef.current && meta?.audioUrl) {
      requestPlay(activeTrackId, meta);
      return;
    }

    if (audio.paused) {
      try {
        audio.volume = prefsRef.current.defaultVolume;
      } catch {
        // Ignore
      }
      setIsPlaying(true);
      void audio.play().catch(() => setIsPlaying(false));
    } else {
      audio.pause();
      setIsPlaying(false);
    }
  }, [activeTrackId, requestPlay]);

  const activeTrackMeta = useMemo(
    () => (activeTrackId ? metaRegistryRef.current.get(activeTrackId) ?? null : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeTrackId, metaVersion],
  );

  const value = useMemo(
    () => ({
      activeTrackId,
      activeTrackMeta,
      activeEmbedId,
      isPlaying,
      isLooping: prefs.isLooping,
      currentTime,
      duration,
      defaultVolume: prefs.defaultVolume,
      autoPlayNext: prefs.autoPlayNext,
      setDefaultVolume,
      setAutoPlayNext,
      toggleLoop,
      setTrackOrder,
      registerAudio,
      updateTrackMeta,
      requestPlay,
      notifyPaused,
      handleTrackEnded,
      seekTo,
      getLiveCurrentTime,
      togglePlayPause,
      playNext: () => playByOffset(1),
      playPrevious: () => playByOffset(-1),
      pauseAll,
      requestEmbedPlay,
      clearActiveEmbed,
    }),
    [
      activeTrackId,
      activeTrackMeta,
      activeEmbedId,
      isPlaying,
      prefs.isLooping,
      currentTime,
      duration,
      prefs.defaultVolume,
      prefs.autoPlayNext,
      setDefaultVolume,
      setAutoPlayNext,
      toggleLoop,
      setTrackOrder,
      registerAudio,
      updateTrackMeta,
      requestPlay,
      notifyPaused,
      handleTrackEnded,
      seekTo,
      getLiveCurrentTime,
      togglePlayPause,
      playByOffset,
      pauseAll,
      requestEmbedPlay,
      clearActiveEmbed,
    ],
  );

  return (
    <AudioPlayerContext.Provider value={value}>
      {children}
    </AudioPlayerContext.Provider>
  );
}

export function useAudioPlayer(): AudioPlayerContextValue {
  const ctx = useContext(AudioPlayerContext);
  if (!ctx) {
    throw new Error('useAudioPlayer must be used within AudioPlayerProvider');
  }
  return ctx;
}
