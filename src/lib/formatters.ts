export function formatAudioTime(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) {
    return '0:00';
  }
  const totalSeconds = Math.floor(seconds);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function formatFileSize(bytes: number | null | undefined): string {
  if (bytes == null || !Number.isFinite(bytes) || bytes <= 0) {
    return '0 MB';
  }
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatRelativeTime(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return 'just now';

  const diffSeconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSeconds < 45) return 'just now';
  if (diffSeconds < 3600) return `${Math.floor(diffSeconds / 60)}m ago`;
  if (diffSeconds < 86400) return `${Math.floor(diffSeconds / 3600)}h ago`;
  if (diffSeconds < 604800) return `${Math.floor(diffSeconds / 86400)}d ago`;

  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

export function cleanDisplayTitle(raw: string | null | undefined, fallback = 'Untitled Demo'): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return fallback;

  // Strip trailing common media extensions and "_cut" / "-cut" suffix
  let cleaned = trimmed
    .replace(/\.(mp3|m4a|wav|aac|ogg|flac|opus|mp4|mov|webm|m4v)$/i, '')
    .replace(/[_-\s]cut(?:\d+)?$/i, '')
    .trim();

  // Friendly formatting for raw screen recordings or untitled recording timestamps
  if (/^screen[_\s-]*recording/i.test(cleaned)) {
    const dateMatch = cleaned.match(/(\d{4}[-_]\d{2}[-_]\d{2})/);
    return dateMatch ? `Screen Recording · ${dateMatch[1].replace(/_/g, '-')}` : 'Screen Recording Clip';
  }
  if (/^untitled\s+(song|video|recording)\s*\(/i.test(cleaned)) {
    return cleaned.replace(/\s*\(.*\)\s*$/, '').trim() || 'Untitled Demo';
  }

  return cleaned || fallback;
}

export function isInternalTestLabel(value: string | null | undefined): boolean {
  const clean = (value ?? '').trim().toLowerCase();
  if (!clean) return false;
  return clean === 'test' || clean === 'qa_test' || clean === 'test_account' || clean === 'internal_test';
}

