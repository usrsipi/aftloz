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
        {/* Abstract Audio Handshake: two opposing diagonal bands interlocking via 4 crisp equalizer bars */}
        <g transform="rotate(32 32 32)">
          {/* Upper-left incoming trade band */}
          <rect
            x="2"
            y="21.5"
            width="13"
            height="7"
            rx="2.5"
            fill="currentColor"
          />
          {/* Lower-right incoming trade band */}
          <rect
            x="49"
            y="35.5"
            width="13"
            height="7"
            rx="2.5"
            fill="currentColor"
          />
          {/* Interlocking equalizer clasp bars */}
          <rect
            x="17.6"
            y="20"
            width="4.8"
            height="19"
            rx="2.4"
            fill="currentColor"
          />
          <rect
            x="25.6"
            y="13"
            width="4.8"
            height="34"
            rx="2.4"
            fill="currentColor"
          />
          <rect
            x="33.6"
            y="17"
            width="4.8"
            height="34"
            rx="2.4"
            fill="#F59E0B"
          />
          <rect
            x="41.6"
            y="25"
            width="4.8"
            height="19"
            rx="2.4"
            fill="currentColor"
          />
        </g>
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
