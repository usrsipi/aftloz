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
    size === 'lg' ? 'h-14 w-14' : size === 'sm' ? 'h-6 w-6' : 'h-8 w-8';
  const textSize =
    size === 'lg' ? 'text-3xl' : size === 'sm' ? 'text-base' : 'text-lg';

  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <img
        src="/aftloz-mascot.png"
        alt="Aftloz mascot"
        width={64}
        height={64}
        decoding="async"
        className={`${iconSize} shrink-0 object-contain invert dark:invert-0`}
      />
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

