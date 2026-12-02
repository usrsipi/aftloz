interface AftlozLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  className?: string;
}

export function AftlozLogo({
  size = 'md',
  showWordmark = false,
  className = '',
}: AftlozLogoProps) {
  const iconSize =
    size === 'lg' ? 'h-12 w-12' : size === 'sm' ? 'h-6 w-6' : 'h-7 w-7';
  const textSize =
    size === 'lg' ? 'text-3xl' : size === 'sm' ? 'text-base' : 'text-lg';

  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        className={`${iconSize} shrink-0`}
      >
        {/* Stylized sharp 'A' */}
        <path
          d="M34.5 7L12.5 54H22.2L26.9 43.2H40.8L44.2 54H53.8L38.8 7H34.5ZM30.1 35.8L35.1 23.6L38.7 35.8H30.1Z"
          fill="currentColor"
        />
        {/* Dynamic energy swoosh */}
        <path
          d="M6 39.5C18.5 31.8 35.5 29.2 58.5 32.8C44.8 34.4 28.5 37.8 11.2 46.4C8.9 47.5 6.8 44.3 6 39.5Z"
          fill="var(--aftloz-accent)"
        />
      </svg>
      {showWordmark ? (
        <span
          className={`font-display ${textSize} font-extrabold tracking-tight text-current whitespace-nowrap`}
        >
          AFTLOZ
        </span>
      ) : null}
    </span>
  );
}
