import {WifiOff} from 'lucide-react';
import {useEffect, useState} from 'react';

export function OfflineIndicator() {
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-0 bottom-3 z-[80] flex justify-center px-4 pointer-events-none"
    >
      <div className="inline-flex items-center gap-2 rounded-full border border-amber-500/30 bg-[#111114]/95 px-4 py-2 text-xs font-semibold text-amber-300 shadow-lg">
        <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>You are offline — showing cached content</span>
      </div>
    </div>
  );
}
