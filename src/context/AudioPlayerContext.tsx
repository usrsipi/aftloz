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
import type {MediaType} from '../types/database';

const AUDIO_PREFS_KEY = 'aftloz_audio_prefs';

interface AudioPreferences {
  defaultVolume: number; // 0..1
  autoPlayNext: boolean;
}

export interface ActiveTrackMeta {
  id: string;
  title: string;
  author: string;
  mediaType: MediaType;
  coverUrl?: string | null;
  coverTheme?: string | null;
  durationSeconds?: number | null;
}

interface AudioPlayerContextValue {
  activeTrackId: string | null;
  activeTrackMeta: ActiveTrackMeta | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  defaultVolume: number;
  autoPlayNext: boolean;
  setDefaultVolume: (volume: number) => void;
  setAutoPlayNext: (enabled: boolean) => void;
  setTrackOrder: (trackIds: string[]) => void;
  registerAudio: (
    trackId: string,
    element: HTMLMediaElement | null,
    meta?: ActiveTrackMeta,
  ) => void;
  updateTrackMeta: (trackId: string, meta: ActiveTrackMeta) => void;
  requestPlay: (trackId: string, meta?: ActiveTrackMeta) => void;
  notifyPaused: (trackId: string) => void;
  handleTrackEnded: (trackId: string) => void;
  seekTo: (seconds: number) => void;
  togglePlayPause: () => void;
  playNext: () => void;
  playPrevious: () => void;
  pauseAll: () => void;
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
      };
    }
  } catch {
    // Ignore storage read errors
  }
  return {defaultVolume: 0.85, autoPlayNext: false};
}

export function AudioPlayerProvider({children}: {children: ReactNode}) {
  const [prefs, setPrefs] = useState<AudioPreferences>(loadAudioPrefs);
  const [activeTrackId, setActiveTrackId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [metaVersion, setMetaVersion] = useState(0);

  const mediaRegistryRef = useRef<Map<string, HTMLMediaElement>>(new Map());
  const metaRegistryRef = useRef<Map<string, ActiveTrackMeta>>(new Map());
  const trackOrderRef = useRef<string[]>([]);

  useEffect(() => {
    try {
      window.localStorage.setItem(AUDIO_PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // Ignore storage write errors
    }
    mediaRegistryRef.current.forEach((media) => {
      media.volume = prefs.defaultVolume;
    });
  }, [prefs]);

  // Attach timeupdate / duration / ended listeners to whichever element is active
  useEffect(() => {
    if (!activeTrackId) {
      setIsPlaying(false);
      return;
    }
    const media = mediaRegistryRef.current.get(activeTrackId);
    if (!media) return;

    const syncState = () => {
      setCurrentTime(Number.isFinite(media.currentTime) ? media.currentTime : 0);
      if (Number.isFinite(media.duration) && media.duration > 0) {
        setDuration(media.duration);
      } else {
        const metaDur = metaRegistryRef.current.get(activeTrackId)?.durationSeconds;
        if (metaDur && metaDur > 0) setDuration(metaDur);
      }
      setIsPlaying(!media.paused && !media.ended);
    };

    syncState();
    media.addEventListener('timeupdate', syncState);
    media.addEventListener('loadedmetadata', syncState);
    media.addEventListener('play', syncState);
    media.addEventListener('pause', syncState);
    return () => {
      media.removeEventListener('timeupdate', syncState);
      media.removeEventListener('loadedmetadata', syncState);
      media.removeEventListener('play', syncState);
      media.removeEventListener('pause', syncState);
    };
  }, [activeTrackId, metaVersion]);

  const setDefaultVolume = useCallback((volume: number) => {
    const clamped = Math.min(1, Math.max(0, volume));
    setPrefs((prev) => ({...prev, defaultVolume: clamped}));
  }, []);

  const setAutoPlayNext = useCallback((enabled: boolean) => {
    setPrefs((prev) => ({...prev, autoPlayNext: enabled}));
  }, []);

  const setTrackOrder = useCallback((trackIds: string[]) => {
    trackOrderRef.current = trackIds;
  }, []);

  const updateTrackMeta = useCallback((trackId: string, meta: ActiveTrackMeta) => {
    metaRegistryRef.current.set(trackId, meta);
    setMetaVersion((v) => v + 1);
  }, []);

  const registerAudio = useCallback(
    (trackId: string, element: HTMLMediaElement | null, meta?: ActiveTrackMeta) => {
      if (meta) {
        metaRegistryRef.current.set(trackId, meta);
      }
      if (element) {
        element.volume = prefs.defaultVolume;
        mediaRegistryRef.current.set(trackId, element);
      } else {
        mediaRegistryRef.current.delete(trackId);
      }
    },
    [prefs.defaultVolume],
  );

  const pauseAll = useCallback(() => {
    mediaRegistryRef.current.forEach((media) => {
      if (!media.paused) media.pause();
    });
    setActiveTrackId(null);
    setIsPlaying(false);
    setCurrentTime(0);
  }, []);

  const requestPlay = useCallback(
    (trackId: string, meta?: ActiveTrackMeta) => {
      if (meta) {
        metaRegistryRef.current.set(trackId, meta);
      }
      mediaRegistryRef.current.forEach((media, id) => {
        if (id !== trackId && !media.paused) {
          media.pause();
        }
      });
      const target = mediaRegistryRef.current.get(trackId);
      if (target) {
        target.volume = prefs.defaultVolume;
        if (Number.isFinite(target.duration) && target.duration > 0) {
          setDuration(target.duration);
        }
      }
      setActiveTrackId(trackId);
      setIsPlaying(true);
      setMetaVersion((v) => v + 1);
    },
    [prefs.defaultVolume],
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
      const idx = activeTrackId ? order.indexOf(activeTrackId) : -1;
      const start = idx === -1 ? (delta > 0 ? 0 : order.length - 1) : idx + delta;
      for (let step = 0; step < order.length; step++) {
        const candidateIdx = (start + delta * step + order.length) % order.length;
        const nextId = order[candidateIdx];
        const nextMedia = mediaRegistryRef.current.get(nextId);
        if (nextMedia) {
          nextMedia.currentTime = 0;
          nextMedia.volume = prefs.defaultVolume;
          requestPlay(nextId);
          void nextMedia.play().catch(() => {
            setIsPlaying(false);
          });
          return;
        }
      }
    },
    [activeTrackId, prefs.defaultVolume, requestPlay],
  );

  const handleTrackEnded = useCallback(
    (trackId: string) => {
      setIsPlaying(false);
      if (!prefs.autoPlayNext) {
        setActiveTrackId((current) => (current === trackId ? null : current));
        return;
      }

      const order = trackOrderRef.current;
      const idx = order.indexOf(trackId);
      if (idx === -1) return;

      for (let i = idx + 1; i < order.length; i += 1) {
        const nextId = order[i];
        const nextMedia = mediaRegistryRef.current.get(nextId);
        if (nextMedia) {
          nextMedia.currentTime = 0;
          nextMedia.volume = prefs.defaultVolume;
          requestPlay(nextId);
          void nextMedia.play().catch(() => {
            setActiveTrackId(null);
            setIsPlaying(false);
          });
          return;
        }
      }
      setActiveTrackId(null);
    },
    [prefs.autoPlayNext, prefs.defaultVolume, requestPlay],
  );

  const seekTo = useCallback(
    (seconds: number) => {
      if (!activeTrackId) return;
      const media = mediaRegistryRef.current.get(activeTrackId);
      if (!media) return;
      const clamped = Math.max(0, Math.min(seconds, media.duration || duration || seconds));
      media.currentTime = clamped;
      setCurrentTime(clamped);
    },
    [activeTrackId, duration],
  );

  const togglePlayPause = useCallback(() => {
    if (!activeTrackId) return;
    const media = mediaRegistryRef.current.get(activeTrackId);
    if (!media) return;
    if (media.paused) {
      media.volume = prefs.defaultVolume;
      setIsPlaying(true);
      void media.play().catch(() => setIsPlaying(false));
    } else {
      media.pause();
      setIsPlaying(false);
    }
  }, [activeTrackId, prefs.defaultVolume]);

  const activeTrackMeta = useMemo(
    () => (activeTrackId ? metaRegistryRef.current.get(activeTrackId) ?? null : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeTrackId, metaVersion],
  );

  const value = useMemo(
    () => ({
      activeTrackId,
      activeTrackMeta,
      isPlaying,
      currentTime,
      duration,
      defaultVolume: prefs.defaultVolume,
      autoPlayNext: prefs.autoPlayNext,
      setDefaultVolume,
      setAutoPlayNext,
      setTrackOrder,
      registerAudio,
      updateTrackMeta,
      requestPlay,
      notifyPaused,
      handleTrackEnded,
      seekTo,
      togglePlayPause,
      playNext: () => playByOffset(1),
      playPrevious: () => playByOffset(-1),
      pauseAll,
    }),
    [
      activeTrackId,
      activeTrackMeta,
      isPlaying,
      currentTime,
      duration,
      prefs.defaultVolume,
      prefs.autoPlayNext,
      setDefaultVolume,
      setAutoPlayNext,
      setTrackOrder,
      registerAudio,
      updateTrackMeta,
      requestPlay,
      notifyPaused,
      handleTrackEnded,
      seekTo,
      togglePlayPause,
      playByOffset,
      pauseAll,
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
