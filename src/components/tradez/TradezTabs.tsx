import {FileAudio, FileVideo} from 'lucide-react';
import type {MediaType} from '../../types/database';

interface TradezTabsProps {
  activeTab: MediaType;
  audioCount: number;
  videoCount: number;
  onChangeTab: (tab: MediaType) => void;
}

export function TradezTabs({
  activeTab,
  audioCount,
  videoCount,
  onChangeTab,
}: TradezTabsProps) {
  return (
    <div
      role="tablist"
      aria-label="Tradez categories"
      className="grid grid-cols-2 gap-1.5 rounded-2xl border border-zinc-200 bg-zinc-100 p-1.5 dark:border-[#1f2432] dark:bg-[#11141c]"
    >
      <button
        type="button"
        role="tab"
        aria-selected={activeTab === 'audio'}
        onClick={() => onChangeTab('audio')}
        className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-3 text-xs font-bold transition-all whitespace-nowrap sm:text-sm ${
          activeTab === 'audio'
            ? 'bg-white text-zinc-900 shadow-sm dark:border dark:border-[#00F0FF]/40 dark:bg-[#090a0f] dark:text-white dark:shadow-[0_0_20px_-8px_rgba(0,240,255,0.45)]'
            : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
        }`}
      >
        <FileAudio
          className="h-4 w-4 shrink-0 text-cyan-600 dark:text-[#00F0FF]"
          aria-hidden="true"
        />
        <span className="truncate">Audio Demo Trades</span>
        <span className="font-mono text-[11px] tabular-nums opacity-70">
          ({audioCount})
        </span>
      </button>

      <button
        type="button"
        role="tab"
        aria-selected={activeTab === 'video'}
        onClick={() => onChangeTab('video')}
        className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-3 text-xs font-bold transition-all whitespace-nowrap sm:text-sm ${
          activeTab === 'video'
            ? 'bg-white text-zinc-900 shadow-sm dark:border dark:border-[#FFB800]/40 dark:bg-[#090a0f] dark:text-white dark:shadow-[0_0_20px_-8px_rgba(255,184,0,0.4)]'
            : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
        }`}
      >
        <FileVideo
          className="h-4 w-4 shrink-0 text-amber-600 dark:text-[#FFB800]"
          aria-hidden="true"
        />
        <span className="truncate">Video Demo Snippets</span>
        <span className="font-mono text-[11px] tabular-nums opacity-70">
          ({videoCount})
        </span>
      </button>
    </div>
  );
}
