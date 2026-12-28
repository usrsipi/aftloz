import {Loader2, Smile} from 'lucide-react';
import {lazy, Suspense, useEffect, useRef} from 'react';
import {useTheme} from '../../context/ThemeContext';

const LazyEmojiPickerInner = lazy(async () => {
  const mod = await import('emoji-picker-react');
  const Picker = mod.default;
  const {EmojiStyle, Theme} = mod;

  function InnerPicker({
    isDarkSurface,
    onSelectEmoji,
  }: {
    isDarkSurface: boolean;
    onSelectEmoji: (emoji: string) => void;
  }) {
    return (
      <Picker
        onEmojiClick={(emojiData) => onSelectEmoji(emojiData.emoji)}
        theme={isDarkSurface ? Theme.DARK : Theme.LIGHT}
        emojiStyle={EmojiStyle.NATIVE}
        lazyLoadEmojis
        width={305}
        height={350}
        searchPlaceHolder="Search emojis..."
        previewConfig={{showPreview: false}}
      />
    );
  }

  return {default: InnerPicker};
});

interface UniversalEmojiPickerProps {
  isOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
  onSelectEmoji: (emoji: string) => void;
}

export function UniversalEmojiPicker({
  isOpen,
  onToggle,
  onClose,
  onSelectEmoji,
}: UniversalEmojiPickerProps) {
  const {isDarkSurface} = useTheme();
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        onClose();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  return (
    <div ref={containerRef} className="relative shrink-0">
      {isOpen ? (
        <div className="absolute bottom-14 left-0 z-30 max-w-[calc(100vw-2.5rem)] overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-[#1f2432] dark:bg-[#11141c]">
          <Suspense
            fallback={
              <div className="flex h-[350px] w-[305px] items-center justify-center text-xs text-zinc-500">
                <Loader2 className="h-5 w-5 animate-spin text-[var(--aftloz-accent)]" />
              </div>
            }
          >
            <LazyEmojiPickerInner
              isDarkSurface={isDarkSurface}
              onSelectEmoji={onSelectEmoji}
            />
          </Suspense>
        </div>
      ) : null}

      <button
        type="button"
        onClick={onToggle}
        aria-label="Open emoji picker"
        aria-expanded={isOpen}
        className={`aftloz-touch flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border transition-colors ${
          isOpen
            ? 'border-[var(--aftloz-accent-border)] bg-[var(--aftloz-accent-soft)] text-[var(--aftloz-accent)]'
            : 'border-zinc-200 bg-zinc-50 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-300 dark:hover:bg-white/[0.1] dark:hover:text-white'
        }`}
      >
        <Smile className="h-5 w-5" />
      </button>
    </div>
  );
}
