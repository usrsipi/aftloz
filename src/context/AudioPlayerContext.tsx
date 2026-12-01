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
  registerAudio: (trackId: string, element: HTMLMediaElement | null) => void;
  requestPlay: (trackId: string) => void;
  notifyPaused: (trackId: string) => void;
  pauseAll: () => void;
}

const AudioPlayerContext = createContext<AudioPlayerContextValue | null>(null);

export function AudioPlayerProvider({children}: {children: ReactNode}) {
  const [activeTrackId, setActiveTrackId] = useState<string | null>(null);
  const mediaRegistryRef = useRef<Map<string, HTMLMediaElement>>(new Map());

  const registerAudio = useCallback(
    (trackId: string, element: HTMLMediaElement | null) => {
      if (element) {
        mediaRegistryRef.current.set(trackId, element);
      } else {
        mediaRegistryRef.current.delete(trackId);
      }
    },
    [],
  );

  const pauseAll = useCallback(() => {
    mediaRegistryRef.current.forEach((media) => {
      if (!media.paused) {
        media.pause();
      }
    });
    setActiveTrackId(null);
  }, []);

  const requestPlay = useCallback((trackId: string) => {
    mediaRegistryRef.current.forEach((media, id) => {
      if (id !== trackId && !media.paused) {
        media.pause();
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
