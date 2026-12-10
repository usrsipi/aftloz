import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

export type LiteModePreference = 'auto' | 'on' | 'off';

const LITE_MODE_PREF_KEY = 'aftloz_lite_mode_pref';
const LITE_BANNER_DISMISSED_KEY = 'aftloz_lite_banner_dismissed';

interface PerformanceContextValue {
  isLiteMode: boolean;
  liteModePreference: LiteModePreference;
  isAutoDetectedLowEnd: boolean;
  bannerDismissed: boolean;
  setLiteModePreference: (pref: LiteModePreference) => void;
  dismissBanner: () => void;
}

const PerformanceContext = createContext<PerformanceContextValue | null>(null);

function detectLowEndDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & {deviceMemory?: number};
  const deviceMemory = nav.deviceMemory;
  const hardwareConcurrency = nav.hardwareConcurrency;

  const lowMemory =
    typeof deviceMemory === 'number' && Number.isFinite(deviceMemory) && deviceMemory <= 3;
  const lowCores =
    typeof hardwareConcurrency === 'number' &&
    Number.isFinite(hardwareConcurrency) &&
    hardwareConcurrency <= 4;

  return lowMemory || lowCores;
}

function readStoredPreference(): LiteModePreference {
  if (typeof window === 'undefined') return 'auto';
  try {
    const raw = window.localStorage.getItem(LITE_MODE_PREF_KEY);
    if (raw === 'on' || raw === 'off' || raw === 'auto') {
      return raw;
    }
  } catch {
    // Ignore storage access errors
  }
  return 'auto';
}

function readBannerDismissed(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(LITE_BANNER_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function PerformanceProvider({children}: {children: ReactNode}) {
  const [isAutoDetectedLowEnd] = useState<boolean>(() => detectLowEndDevice());
  const [liteModePreference, setLiteModePreferenceState] = useState<LiteModePreference>(
    readStoredPreference,
  );
  const [bannerDismissed, setBannerDismissed] = useState<boolean>(readBannerDismissed);

  const isLiteMode =
    liteModePreference === 'on'
      ? true
      : liteModePreference === 'off'
        ? false
        : isAutoDetectedLowEnd;

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.classList.toggle('aftloz-lite', isLiteMode);
  }, [isLiteMode]);

  const setLiteModePreference = useCallback((pref: LiteModePreference) => {
    setLiteModePreferenceState(pref);
    try {
      window.localStorage.setItem(LITE_MODE_PREF_KEY, pref);
    } catch {
      // Ignore storage write errors
    }
  }, []);

  const dismissBanner = useCallback(() => {
    setBannerDismissed(true);
    try {
      window.localStorage.setItem(LITE_BANNER_DISMISSED_KEY, '1');
    } catch {
      // Ignore storage write errors
    }
  }, []);

  const value = useMemo<PerformanceContextValue>(
    () => ({
      isLiteMode,
      liteModePreference,
      isAutoDetectedLowEnd,
      bannerDismissed,
      setLiteModePreference,
      dismissBanner,
    }),
    [
      isLiteMode,
      liteModePreference,
      isAutoDetectedLowEnd,
      bannerDismissed,
      setLiteModePreference,
      dismissBanner,
    ],
  );

  return (
    <PerformanceContext.Provider value={value}>{children}</PerformanceContext.Provider>
  );
}

export function usePerformance(): PerformanceContextValue {
  const ctx = useContext(PerformanceContext);
  if (!ctx) {
    throw new Error('usePerformance must be used within PerformanceProvider');
  }
  return ctx;
}
