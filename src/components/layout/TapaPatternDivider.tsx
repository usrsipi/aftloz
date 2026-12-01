export function TapaPatternDivider({className = ''}: {className?: string}) {
  return (
    <div
      className={`flex items-center gap-3 select-none ${className}`}
      aria-hidden="true"
    >
      <div className="h-px flex-1 bg-zinc-200 dark:bg-zinc-800" />
      <svg
        width="44"
        height="10"
        viewBox="0 0 44 10"
        fill="none"
        className="shrink-0 text-cyan-600/70 dark:text-[#00F0FF]/70"
      >
        <path
          d="M1 5L6 1L11 5L6 9L1 5Z"
          stroke="currentColor"
          strokeWidth="1.2"
        />
        <path
          d="M17 5L22 1L27 5L22 9L17 5Z"
          stroke="currentColor"
          strokeWidth="1.2"
        />
        <path
          d="M33 5L38 1L43 5L38 9L33 5Z"
          stroke="currentColor"
          strokeWidth="1.2"
        />
      </svg>
      <div className="h-px flex-1 bg-zinc-200 dark:bg-zinc-800" />
    </div>
  );
}
