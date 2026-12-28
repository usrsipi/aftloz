import {Check, ChevronDown, Globe, Search, X} from 'lucide-react';
import {useEffect, useMemo, useRef, useState} from 'react';
import {
  getCountryByCode,
  searchCountries,
} from '../../lib/countries';

interface CountryFlagProps {
  code: string | null | undefined;
  size?: 'xs' | 'sm' | 'md';
  showLabel?: boolean;
  className?: string;
}

export function CountryFlag({
  code,
  size = 'sm',
  showLabel = false,
  className = '',
}: CountryFlagProps) {
  const country = getCountryByCode(code);
  if (!country) return null;

  const sizeClass =
    size === 'xs'
      ? 'text-[11px]'
      : size === 'md'
        ? 'text-[15px]'
        : 'text-[13px]';

  return (
    <span
      title={country.name}
      aria-label={country.name}
      className={`inline-flex shrink-0 items-center gap-1 align-middle leading-none ${className}`}
    >
      <span className={sizeClass} role="img" aria-hidden="true">
        {country.flag}
      </span>
      {showLabel ? (
        <span className="truncate text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
          {country.name}
        </span>
      ) : null}
    </span>
  );
}

interface CountryFlagPickerProps {
  value: string | null | undefined;
  onChange: (nextCode: string | null) => void;
  id?: string;
  label?: string;
  placeholder?: string;
  disabled?: boolean;
}

export function CountryFlagPicker({
  value,
  onChange,
  id = 'country-flag-picker',
  label,
  placeholder = 'Select country (optional)',
  disabled = false,
}: CountryFlagPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);

  const selected = getCountryByCode(value);

  const filtered = useMemo(() => searchCountries(query), [query]);
  const pinnedList = useMemo(
    () => (query.trim() ? [] : filtered.filter((c) => c.pinned)),
    [filtered, query],
  );
  const otherList = useMemo(
    () => (query.trim() ? filtered : filtered.filter((c) => !c.pinned)),
    [filtered, query],
  );

  useEffect(() => {
    if (!open) return;
    const raf = window.requestAnimationFrame(() => searchRef.current?.focus());
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKey);
    return () => {
      window.cancelAnimationFrame(raf);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const handleSelect = (code: string | null) => {
    onChange(code);
    setOpen(false);
    setQuery('');
  };

  return (
    <div ref={containerRef} className="relative">
      {label ? (
        <label
          htmlFor={id}
          className="mb-1.5 block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
        >
          {label}
        </label>
      ) : null}

      <div className="flex items-center gap-1.5">
        <button
          id={id}
          type="button"
          disabled={disabled}
          onClick={() => setOpen((curr) => !curr)}
          aria-expanded={open}
          aria-haspopup="listbox"
          className="flex min-h-[42px] min-w-0 flex-1 items-center justify-between gap-2 rounded-xl border border-zinc-200/80 bg-white px-3.5 text-left text-sm transition-colors hover:border-zinc-300 focus:border-[var(--aftloz-accent)] focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)] dark:hover:border-white/[0.16]"
        >
          {selected ? (
            <span className="flex min-w-0 items-center gap-2 text-zinc-900 dark:text-zinc-100">
              <span className="text-base leading-none" role="img" aria-hidden="true">
                {selected.flag}
              </span>
              <span className="truncate font-medium">{selected.name}</span>
              <span className="shrink-0 font-mono text-[10px] font-semibold uppercase text-zinc-400">
                {selected.code}
              </span>
            </span>
          ) : (
            <span className="flex min-w-0 items-center gap-2 text-zinc-400">
              <Globe className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{placeholder}</span>
            </span>
          )}
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-zinc-400 transition-transform ${open ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>

        {selected && !disabled ? (
          <button
            type="button"
            onClick={() => handleSelect(null)}
            aria-label="Clear country flag"
            title="Remove country flag"
            className="flex min-h-[42px] min-w-[42px] shrink-0 items-center justify-center rounded-xl border border-zinc-200/80 bg-white text-zinc-400 transition-colors hover:border-[#B87A70]/40 hover:text-[#B87A70] dark:border-white/[0.08] dark:bg-[var(--aftloz-surface)] dark:hover:border-[#B87A70]/40 dark:hover:text-[#D19E95]"
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}
      </div>

      {open ? (
        <div
          role="listbox"
          aria-label="Choose country"
          className="absolute left-0 right-0 z-50 mt-1.5 overflow-hidden rounded-xl border border-zinc-200/80 bg-white shadow-2xl dark:border-white/[0.1] dark:bg-[var(--aftloz-surface-raised)]"
        >
          <div className="flex items-center gap-2 border-b border-zinc-200/70 px-3 py-2 dark:border-white/[0.07]">
            <Search className="h-3.5 w-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
            <input
              ref={searchRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search country or code (e.g. Tonga, NZ)..."
              className="w-full bg-transparent text-xs text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:text-zinc-100"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>

          <div className="max-h-60 overflow-y-auto p-1.5">
            <button
              type="button"
              onClick={() => handleSelect(null)}
              className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                !selected
                  ? 'aftloz-accent-soft font-semibold'
                  : 'text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-white/[0.05]'
              }`}
            >
              <span className="flex items-center gap-2">
                <Globe className="h-3.5 w-3.5 opacity-70" aria-hidden="true" />
                <span>No flag shown</span>
              </span>
              {!selected ? <Check className="h-3.5 w-3.5" /> : null}
            </button>

            {pinnedList.length > 0 ? (
              <>
                <p className="px-2.5 pb-1 pt-2 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-400">
                  Pasifika &amp; Community
                </p>
                {pinnedList.map((c) => {
                  const isActive = selected?.code === c.code;
                  return (
                    <button
                      key={c.code}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      onClick={() => handleSelect(c.code)}
                      className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                        isActive
                          ? 'aftloz-accent-soft font-semibold'
                          : 'text-zinc-800 hover:bg-zinc-100 dark:text-zinc-100 dark:hover:bg-white/[0.05]'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <span className="text-base leading-none" role="img" aria-hidden="true">
                          {c.flag}
                        </span>
                        <span className="truncate">{c.name}</span>
                        <span className="font-mono text-[10px] text-zinc-400">{c.code}</span>
                      </span>
                      {isActive ? <Check className="h-3.5 w-3.5 shrink-0" /> : null}
                    </button>
                  );
                })}
                <p className="px-2.5 pb-1 pt-2.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-400">
                  All Countries
                </p>
              </>
            ) : null}

            {otherList.map((c) => {
              const isActive = selected?.code === c.code;
              return (
                <button
                  key={c.code}
                  type="button"
                  role="option"
                  aria-selected={isActive}
                  onClick={() => handleSelect(c.code)}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                    isActive
                      ? 'aftloz-accent-soft font-semibold'
                      : 'text-zinc-800 hover:bg-zinc-100 dark:text-zinc-100 dark:hover:bg-white/[0.05]'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span className="text-base leading-none" role="img" aria-hidden="true">
                      {c.flag}
                    </span>
                    <span className="truncate">{c.name}</span>
                    <span className="font-mono text-[10px] text-zinc-400">{c.code}</span>
                  </span>
                  {isActive ? <Check className="h-3.5 w-3.5 shrink-0" /> : null}
                </button>
              );
            })}

            {filtered.length === 0 ? (
              <p className="px-3 py-4 text-center text-xs text-zinc-400">
                No matching countries found.
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
