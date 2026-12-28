import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {registerChunkRecoveryHandlers} from './utils/chunkRecovery';

registerChunkRecoveryHandlers();

const GOOGLE_FONTS_HREF =
  'https://fonts.googleapis.com/css2?family=Archivo:wght@600;700;800&family=JetBrains+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap';

if (typeof document !== 'undefined' && !document.querySelector(`link[href="${GOOGLE_FONTS_HREF}"]`)) {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = GOOGLE_FONTS_HREF;
  document.head.appendChild(link);
}

if (typeof window !== 'undefined') {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker
      .getRegistrations()
      .then((registrations) => {
        registrations.forEach((registration) => {
          void registration.unregister().catch(() => undefined);
        });
      })
      .catch(() => undefined);
  }
  if ('caches' in window) {
    caches
      .keys()
      .then((keys) => {
        keys.forEach((key) => {
          void caches.delete(key).catch(() => undefined);
        });
      })
      .catch(() => undefined);
  }
}

createRoot(document.getElementById('root')!).render(<App />);
