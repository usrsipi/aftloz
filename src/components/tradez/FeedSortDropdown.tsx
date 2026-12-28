import {ArrowUpDown, Check, ChevronDown} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import {useEffect, useRef, useState} from 'react';

export type FeedSortValue =
  | 'newest'
  | 'most_liked'
  | 'most_plays'
  | 'most_commented'
  | 'most_disliked'
  | 'oldest';

const SORT_OPTIONS: Array<{value: FeedSortValue; label: string}> = [
  {value: 'newest', label: 'Newest'},
  {value: 'most_liked', label: 'Most Liked'},
  {value: 'most_plays', label: 'Most Plays'},
  {value: 'most_commented', label: 'Most Commented'},
  {value: 'most_disliked', label: 'Most Disliked'},
  {value: 'oldest', label: 'Oldest'},
];

interface FeedSortDropdownProps {
  value: FeedSortValue;
  onChange: (next: FeedSortValue) => void;
}

export function FeedSortDropdown({value, onChange}: FeedSortDropdownProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const activeLabel =
    SORT_OPTIONS.find((opt) => opt.value === value)?.label ?? 'Newest';

  return (
    <div ref={rootRef} className="relative inline-flex shrink-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Sort feed: ${activeLabel}`}
        className={`aftloz-card inline-flex min-h-[40px] items-center gap-2 rounded-xl border px-3 text-xs font-semibold transition-colors ${
          open
            ? 'border-[var(--aftloz-accent-border)] text-zinc-900 dark:text-[#F4F2EE]'
            : 'border-zinc-200/80 text-zinc-700 hover:border-zinc-300 hover:text-zinc-900 dark:border-white/[0.08] dark:text-zinc-200 dark:hover:border-white/[0.16] dark:hover:text-white'
        }`}
      >
        <ArrowUpDown className="h-3.5 w-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
        <span className="whitespace-nowrap">{activeLabel}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-zinc-400 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      <AnimatePresence>
        {open ? (
          <motion.ul
            role="listbox"
            aria-label="Sort options"
            initial={{opacity: 0, y: 6, scale: 0.97}}
            animate={{opacity: 1, y: 0, scale: 1}}
            exit={{opacity: 0, y: 4, scale: 0.98}}
            transition={{duration: 0.14, ease: [0.22, 1, 0.36, 1]}}
            className="aftloz-card absolute right-0 top-full z-40 mt-1.5 w-48 overflow-hidden rounded-xl border border-zinc-200/80 p-1 shadow-2xl dark:border-white/[0.09] dark:bg-[#141417]"
          >
            {SORT_OPTIONS.map((opt) => {
              const selected = opt.value === value;
              return (
                <li key={opt.value} role="option" aria-selected={selected}>
                  <button
                    type="button"
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                      selected
                        ? 'bg-zinc-200/70 text-zinc-950 dark:bg-white/[0.08] dark:text-[#F4F2EE]'
                        : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-white/[0.05] dark:hover:text-white'
                    }`}
                  >
                    <span>{opt.label}</span>
                    {selected ? (
                      <Check
                        className="aftloz-accent-text h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      />
                    ) : null}
                  </button>
                </li>
              );
            })}
          </motion.ul>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
