import {useCallback, useEffect, useState} from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{outcome: 'accepted' | 'dismissed'}>;
}

type Listener = () => void;

let sharedDeferredPrompt: BeforeInstallPromptEvent | null = null;
let sharedIsInstalled = false;
let listenersInitialized = false;
const listeners = new Set<Listener>();

function notifyListeners() {
  listeners.forEach((listener) => listener());
}

function readIsStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as {standalone?: boolean}).standalone === true
  );
}

function readIsIOS(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) && !(window as unknown as {MSStream?: unknown}).MSStream;
}

function ensureGlobalListeners() {
  if (listenersInitialized || typeof window === 'undefined') return;
  listenersInitialized = true;
  sharedIsInstalled = readIsStandalone();

  window.addEventListener('beforeinstallprompt', (event: Event) => {
    event.preventDefault();
    sharedDeferredPrompt = event as BeforeInstallPromptEvent;
    notifyListeners();
  });

  window.addEventListener('appinstalled', () => {
    sharedIsInstalled = true;
    sharedDeferredPrompt = null;
    notifyListeners();
  });
}

// Start capturing immediately on module load so beforeinstallprompt is never missed before Settings mounts.
ensureGlobalListeners();

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(
    () => sharedDeferredPrompt,
  );
  const [isInstalled, setIsInstalled] = useState<boolean>(() =>
    sharedIsInstalled || readIsStandalone(),
  );
  const [isIOS, setIsIOS] = useState<boolean>(() => readIsIOS() && !readIsStandalone());

  useEffect(() => {
    ensureGlobalListeners();
    const sync = () => {
      const standalone = sharedIsInstalled || readIsStandalone();
      setIsInstalled(standalone);
      setIsIOS(readIsIOS() && !standalone);
      setDeferredPrompt(sharedDeferredPrompt);
    };
    sync();
    listeners.add(sync);

    const mediaQuery = window.matchMedia('(display-mode: standalone)');
    const handleDisplayModeChange = () => sync();
    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', handleDisplayModeChange);
    }

    return () => {
      listeners.delete(sync);
      if (typeof mediaQuery.removeEventListener === 'function') {
        mediaQuery.removeEventListener('change', handleDisplayModeChange);
      }
    };
  }, []);

  const promptInstall = useCallback(async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    const promptEvent = sharedDeferredPrompt;
    if (!promptEvent) return 'unavailable';
    await promptEvent.prompt();
    const {outcome} = await promptEvent.userChoice;
    sharedDeferredPrompt = null;
    if (outcome === 'accepted') {
      sharedIsInstalled = true;
    }
    notifyListeners();
    return outcome;
  }, []);

  return {
    canInstall: !isInstalled && (deferredPrompt !== null || isIOS),
    hasNativePrompt: !isInstalled && deferredPrompt !== null,
    isInstalled,
    isIOS,
    promptInstall,
  };
}
