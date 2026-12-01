import EmojiPicker, {EmojiStyle, Theme, type EmojiClickData} from 'emoji-picker-react';
import {Smile} from 'lucide-react';
import {useEffect, useRef} from 'react';
import {useTheme} from '../../context/ThemeContext';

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

  const handleEmojiClick = (emojiData: EmojiClickData) => {
    onSelectEmoji(emojiData.emoji);
  };

  return (
    <div ref={containerRef} className="relative shrink-0">
      {isOpen ? (
        <div className="absolute bottom-14 left-0 z-30 max-w-[calc(100vw-2.5rem)] overflow-hidden rounded-2xl border border-zinc-200 shadow-2xl dark:border-[#1f2432]">
          <EmojiPicker
            onEmojiClick={handleEmojiClick}
            theme={isDarkSurface ? Theme.DARK : Theme.LIGHT}
            emojiStyle={EmojiStyle.GOOGLE}
            lazyLoadEmojis
            width={305}
            height={350}
            searchPlaceHolder="Search emojis..."
            previewConfig={{showPreview: false}}
          />
        </div>
      ) : null}

      <button
        type="button"
        onClick={onToggle}
        aria-label="Open emoji picker"
        aria-expanded={isOpen}
        className={`flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border transition-colors ${
          isOpen
            ? 'border-[#00F0FF]/60 bg-[#00F0FF]/15 text-cyan-600 dark:text-[#00F0FF]'
            : 'border-zinc-200 bg-zinc-50 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:border-zinc-800 dark:bg-[#090a0f] dark:text-zinc-300 dark:hover:bg-zinc-800'
        }`}
      >
        <Smile className="h-5 w-5" />
      </button>
    </div>
  );
}
