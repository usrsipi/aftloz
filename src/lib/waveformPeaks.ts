const WAVEFORM_PEAKS_CACHE_PREFIX = 'aftloz_wf_v1_';
const DEFAULT_BAR_COUNT = 72;

/**
 * Normalize an arbitrary numeric array into 0..100 integer peaks.
 */
export function normalizePeaks(raw: number[], targetBars = DEFAULT_BAR_COUNT): number[] {
  if (!Array.isArray(raw) || raw.length === 0) return [];
  const resampled: number[] = [];
  const step = raw.length / targetBars;

  for (let i = 0; i < targetBars; i += 1) {
    const start = Math.floor(i * step);
    const end = Math.max(start + 1, Math.min(raw.length, Math.floor((i + 1) * step)));
    let maxVal = 0;
    for (let j = start; j < end; j += 1) {
      const v = Number(raw[j]);
      if (Number.isFinite(v) && Math.abs(v) > maxVal) {
        maxVal = Math.abs(v);
      }
    }
    resampled.push(maxVal);
  }

  const globalMax = Math.max(...resampled, 0.001);
  return resampled.map((v) =>
    Math.max(8, Math.min(100, Math.round((v / globalMax) * 100))),
  );
}

/**
 * Validate and sanitize peaks loaded from Postgres JSONB or localStorage.
 */
export function sanitizeWaveformPeaks(input: unknown): number[] | null {
  if (!Array.isArray(input) || input.length < 16 || input.length > 160) {
    return null;
  }
  const nums: number[] = [];
  for (const item of input) {
    const n = Number(item);
    if (!Number.isFinite(n)) return null;
    nums.push(Math.max(0, Math.min(100, Math.round(n))));
  }
  const max = Math.max(...nums);
  if (max <= 0) return null;
  return nums;
}

/**
 * Decode an uploaded audio File/Blob once in the browser and extract ~72 normalized peaks (0..100 ints).
 * Returns null gracefully if the browser cannot decode the format.
 */
export async function extractWaveformPeaksFromBlob(
  blob: Blob,
  barCount = DEFAULT_BAR_COUNT,
): Promise<number[] | null> {
  if (typeof window === 'undefined') return null;
  const AudioCtxCtor =
    window.AudioContext ||
    (window as unknown as {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
  if (!AudioCtxCtor) return null;

  let ctx: AudioContext | null = null;
  try {
    const arrayBuffer = await blob.arrayBuffer();
    ctx = new AudioCtxCtor();
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const channelData = audioBuffer.getChannelData(0);
    const secondChannel = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : null;
    const totalSamples = channelData.length;
    if (totalSamples < barCount) return null;

    const samplesPerBar = Math.floor(totalSamples / barCount);
    const rawPeaks: number[] = new Array(barCount);

    for (let i = 0; i < barCount; i += 1) {
      const start = i * samplesPerBar;
      const end = Math.min(totalSamples, start + samplesPerBar);
      const stride = Math.max(1, Math.floor((end - start) / 256));
      let peak = 0;
      for (let j = start; j < end; j += stride) {
        const s1 = Math.abs(channelData[j]);
        const s2 = secondChannel ? Math.abs(secondChannel[j]) : 0;
        const amp = s2 > s1 ? s2 : s1;
        if (amp > peak) peak = amp;
      }
      rawPeaks[i] = peak;
    }

    const normalized = normalizePeaks(rawPeaks, barCount);
    return normalized.length >= 16 ? normalized : null;
  } catch {
    return null;
  } finally {
    if (ctx && ctx.state !== 'closed') {
      void ctx.close().catch(() => undefined);
    }
  }
}

/**
 * Decode peaks lazily from a remote audio URL (only called when a legacy track without stored peaks is played).
 */
export async function extractWaveformPeaksFromUrl(
  url: string,
  barCount = DEFAULT_BAR_COUNT,
): Promise<number[] | null> {
  try {
    const res = await fetch(url, {mode: 'cors', credentials: 'omit'});
    if (!res.ok) return null;
    const contentLength = Number(res.headers.get('content-length') ?? 0);
    // Skip decoding huge remote files on demand (> 15 MB) to protect mobile RAM
    if (contentLength > 15 * 1024 * 1024) return null;
    const blob = await res.blob();
    if (blob.size > 15 * 1024 * 1024) return null;
    return await extractWaveformPeaksFromBlob(blob, barCount);
  } catch {
    return null;
  }
}

export function getCachedWaveformPeaks(trackId: string): number[] | null {
  try {
    const raw = window.localStorage.getItem(`${WAVEFORM_PEAKS_CACHE_PREFIX}${trackId}`);
    if (!raw) return null;
    return sanitizeWaveformPeaks(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function setCachedWaveformPeaks(trackId: string, peaks: number[]): void {
  try {
    const sanitized = sanitizeWaveformPeaks(peaks);
    if (!sanitized) return;
    window.localStorage.setItem(
      `${WAVEFORM_PEAKS_CACHE_PREFIX}${trackId}`,
      JSON.stringify(sanitized),
    );
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Deterministic calm bar silhouette used strictly as an instant placeholder for legacy tracks
 * before real peaks are decoded or if CORS blocks decoding.
 */
export function buildPlaceholderBars(trackId: string, barCount = DEFAULT_BAR_COUNT): number[] {
  let seed = 2166136261;
  for (let i = 0; i < trackId.length; i += 1) {
    seed ^= trackId.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }
  return Array.from({length: barCount}, (_, idx) => {
    const a = Math.sin((idx + (seed & 31)) * 0.45) * 0.25;
    const b = Math.cos(idx * 1.1 + ((seed >> 5) & 15)) * 0.18;
    const env = 0.35 + 0.28 * Math.sin((idx / (barCount - 1)) * Math.PI);
    return Math.max(16, Math.min(88, Math.round((a + b + env) * 82)));
  });
}
