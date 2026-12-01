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

const AUDIO_PREFS_KEY = 'aftloz_audio_prefs';

interface AudioPreferences {
  defaultVolume: number; // 0..1
  autoPlayNext: boolean;
}

interface AudioPlayerContextValue {
  activeTrackId: string | null;
  defaultVolume: number;
  autoPlayNext: boolean;
  setDefaultVolume: (volume: number) => void;
  setAutoPlayNext: (enabled: boolean) => void;
  setTrackOrder: (trackIds: string[]) => void;
  registerAudio: (trackId: string, element: HTMLMediaElement | null) => void;
  requestPlay: (trackId: string) => void;
  notifyPaused: (trackId: string) => void;
  handleTrackEnded: (trackId: string) => void;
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
  const mediaRegistryRef = useRef<Map<string, HTMLMediaElement>>(new Map());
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

  const registerAudio = useCallback(
    (trackId: string, element: HTMLMediaElement | null) => {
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
  }, []);

  const requestPlay = useCallback(
    (trackId: string) => {
      mediaRegistryRef.current.forEach((media, id) => {
        if (id !== trackId && !media.paused) {
          media.pause();
        }
      });
      const target = mediaRegistryRef.current.get(trackId);
      if (target) {
        target.volume = prefs.defaultVolume;
      }
      setActiveTrackId(trackId);
    },
    [prefs.defaultVolume],
  );

  const notifyPaused = useCallback((trackId: string) => {
    setActiveTrackId((current) => (current === trackId ? null : current));
  }, []);

  const handleTrackEnded = useCallback(
    (trackId: string) => {
      setActiveTrackId((current) => (current === trackId ? null : current));
      if (!prefs.autoPlayNext) return;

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
          });
          break;
        }
      }
    },
    [prefs.autoPlayNext, prefs.defaultVolume, requestPlay],
  );

  const value = useMemo(
    () => ({
      activeTrackId,
      defaultVolume: prefs.defaultVolume,
      autoPlayNext: prefs.autoPlayNext,
      setDefaultVolume,
      setAutoPlayNext,
      setTrackOrder,
      registerAudio,
      requestPlay,
      notifyPaused,
      handleTrackEnded,
      pauseAll,
    }),
    [
      activeTrackId,
      prefs.defaultVolume,
      prefs.autoPlayNext,
      setDefaultVolume,
      setAutoPlayNext,
      setTrackOrder,
      registerAudio,
      requestPlay,
      notifyPaused,
      handleTrackEnded,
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
