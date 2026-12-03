import {ArrowLeftRight, Flame, Music2, ShieldCheck} from 'lucide-react';
import {useEffect, useState} from 'react';
import {communityService, type LiveTickerEvent} from '../../services/communityService';

interface LiveTickerBarProps {
  onClickTrack?: (trackId: string) => void;
  onClickDuel?: (roomId: string) => void;
  onClickCrews?: () => void;
}

export function LiveTickerBar({
  onClickTrack,
  onClickDuel,
  onClickCrews,
}: LiveTickerBarProps) {
  const [events, setEvents] = useState<LiveTickerEvent[]>([]);

  useEffect(() => {
    let active = true;
    const load = () => {
      void communityService
        .fetchLiveTickerEvents()
        .then((items) => {
          if (active) setEvents(items);
        })
        .catch(() => undefined);
    };
    load();
    const timer = window.setInterval(load, 45_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  if (events.length === 0) return null;

  const looped = [...events, ...events];

  return (
    <div
      aria-label="Live community ticker"
      className="aftloz-ticker-wrap relative shrink-0 overflow-hidden border-b border-zinc-200/70 bg-zinc-100/75 py-1.5 dark:border-white/[0.06] dark:bg-[var(--aftloz-rail)]"
    >
      <div className="aftloz-ticker-track items-center gap-6 px-4">
        {looped.map((ev, idx) => (
          <button
            key={`${ev.id}-${idx}`}
            type="button"
            onClick={() => {
              if (ev.trackId) onClickTrack?.(ev.trackId);
              else if (ev.roomId) onClickDuel?.(ev.roomId);
              else if (ev.kind === 'crew') onClickCrews?.();
            }}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[11px] font-semibold text-zinc-600 transition-colors hover:text-[var(--aftloz-accent)] dark:text-zinc-300 dark:hover:text-[var(--aftloz-accent)]"
          >
            {ev.kind === 'drop' ? (
              <Music2 className="aftloz-accent-text h-3 w-3 shrink-0" aria-hidden="true" />
            ) : ev.kind === 'duel' ? (
              <ArrowLeftRight className="h-3 w-3 shrink-0 text-emerald-400" aria-hidden="true" />
            ) : ev.kind === 'clash' ? (
              <Flame className="h-3 w-3 shrink-0 text-rose-400" aria-hidden="true" />
            ) : (
              <ShieldCheck className="h-3 w-3 shrink-0 text-amber-400" aria-hidden="true" />
            )}
            <span>{ev.text}</span>
            <span className="ml-3 text-zinc-400/50 dark:text-zinc-600">•</span>
          </button>
        ))}
      </div>
    </div>
  );
}
