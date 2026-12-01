import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

interface AudioPlayerContextValue {
  activeTrackId: string | null;
  registerAudio: (trackId: string, element: HTMLAudioElement | null) => void;
  requestPlay: (trackId: string) => void;
  notifyPaused: (trackId: string) => void;
  pauseAll: () => void;
}

const AudioPlayerContext = createContext<AudioPlayerContextValue | null>(null);

export function AudioPlayerProvider({children}: {children: ReactNode}) {
  const [activeTrackId, setActiveTrackId] = useState<string | null>(null);
  const audioRegistryRef = useRef<Map<string, HTMLAudioElement>>(new Map());

  const registerAudio = useCallback(
    (trackId: string, element: HTMLAudioElement | null) => {
      if (element) {
        audioRegistryRef.current.set(trackId, element);
      } else {
        audioRegistryRef.current.delete(trackId);
      }
    },
    [],
  );

  const pauseAll = useCallback(() => {
    audioRegistryRef.current.forEach((audio) => {
      if (!audio.paused) {
        audio.pause();
      }
    });
    setActiveTrackId(null);
  }, []);

  const requestPlay = useCallback((trackId: string) => {
    audioRegistryRef.current.forEach((audio, id) => {
      if (id !== trackId && !audio.paused) {
        audio.pause();
      }
    });
    setActiveTrackId(trackId);
  }, []);

  const notifyPaused = useCallback((trackId: string) => {
    setActiveTrackId((current) => (current === trackId ? null : current));
  }, []);

  const value = useMemo(
    () => ({
      activeTrackId,
      registerAudio,
      requestPlay,
      notifyPaused,
      pauseAll,
    }),
    [activeTrackId, registerAudio, requestPlay, notifyPaused, pauseAll],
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
