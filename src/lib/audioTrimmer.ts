import {Mp3Encoder} from '@breezystack/lamejs';

export const MIN_TRIM_SECONDS = 15;
export const MAX_TRIM_SECONDS = 20;
const TARGET_SAMPLE_RATE = 44100;
const TARGET_MP3_KBPS = 192;

export interface DecodedAudioForTrim {
  buffer: AudioBuffer;
  peaks: number[];
  duration: number;
}

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  return (
    window.AudioContext ||
    (window as unknown as {webkitAudioContext?: typeof AudioContext})
      .webkitAudioContext ||
    null
  );
}

export function computeWaveformPeaks(
  buffer: AudioBuffer,
  bars = 120,
): number[] {
  const ch0 = buffer.getChannelData(0);
  const ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : null;
  const totalSamples = ch0.length;
  if (totalSamples === 0) {
    return Array.from({length: bars}, () => 0.15);
  }

  const samplesPerBar = Math.max(1, Math.floor(totalSamples / bars));
  const rawPeaks: number[] = [];
  let maxPeak = 0.001;

  for (let i = 0; i < bars; i++) {
    const start = i * samplesPerBar;
    const end = Math.min(totalSamples, start + samplesPerBar);
    const step = Math.max(1, Math.floor((end - start) / 28));
    let barPeak = 0;
    for (let j = start; j < end; j += step) {
      const s0 = Math.abs(ch0[j]);
      const s1 = ch1 ? Math.abs(ch1[j]) : 0;
      const abs = Math.max(s0, s1);
      if (abs > barPeak) barPeak = abs;
    }
    rawPeaks.push(barPeak);
    if (barPeak > maxPeak) maxPeak = barPeak;
  }

  return rawPeaks.map((p) => {
    const normalized = p / maxPeak;
    return Math.max(0.08, Math.min(1, normalized));
  });
}

export async function decodeAudioForTrim(
  file: File,
): Promise<DecodedAudioForTrim> {
  const AudioCtx = getAudioContextConstructor();
  if (!AudioCtx) {
    throw new Error('Audio editing is not supported on this browser.');
  }

  const ctx = new AudioCtx();
  try {
    const arrayBuffer = await file.arrayBuffer();
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const duration = audioBuffer.duration;
    if (!Number.isFinite(duration) || duration <= 0) {
      throw new Error('This audio file appears to be empty.');
    }
    const peaks = computeWaveformPeaks(audioBuffer, 120);
    return {buffer: audioBuffer, peaks, duration};
  } catch (err) {
    const detail = err instanceof Error ? err.message : '';
    throw new Error(
      detail.includes('supported')
        ? detail
        : 'Could not open this audio file for trimming on your device. Try an MP3, WAV, or M4A file.',
    );
  } finally {
    await ctx.close().catch(() => undefined);
  }
}

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

function floatToInt16Pcm(
  samples: Float32Array,
  sampleRate: number,
  gain = 1,
): Int16Array {
  const out = new Int16Array(samples.length);
  const fadeSamples = Math.min(Math.floor(sampleRate * 0.006), Math.floor(samples.length / 8));

  for (let i = 0; i < samples.length; i++) {
    let val = samples[i] * gain;

    // Gentle 6ms edge fade prevents clicks/pops on trim boundaries
    if (fadeSamples > 0) {
      if (i < fadeSamples) {
        val *= i / fadeSamples;
      } else if (i >= samples.length - fadeSamples) {
        val *= (samples.length - 1 - i) / fadeSamples;
      }
    }

    // Soft-ceiling safety limiter at 0.985 to avoid harsh digital clipping
    if (val > 0.985) {
      val = 0.985 + Math.tanh((val - 0.985) * 4) * 0.014;
    } else if (val < -0.985) {
      val = -0.985 - Math.tanh((-val - 0.985) * 4) * 0.014;
    }

    const clamped = Math.max(-1, Math.min(1, val));
    out[i] = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
  }
  return out;
}

function encodeWavFallback(
  channels: Int16Array[],
  sampleRate: number,
): ArrayBuffer {
  const numChannels = channels.length;
  const bytesPerSample = 2;
  const outSampleCount = channels[0].length;
  const dataByteLength = outSampleCount * numChannels * bytesPerSample;
  const wavBuffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(wavBuffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * bytesPerSample, true);
  view.setUint16(32, numChannels * bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataByteLength, true);

  let offset = 44;
  for (let i = 0; i < outSampleCount; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      view.setInt16(offset, channels[ch][i], true);
      offset += 2;
    }
  }
  return wavBuffer;
}

async function encodeStereoMp3Async(
  leftPcm: Int16Array,
  rightPcm: Int16Array | null,
  sampleRate: number,
  onProgress?: (percent: number) => void,
): Promise<Blob> {
  const numChannels = rightPcm ? 2 : 1;
  const encoder = new Mp3Encoder(numChannels, sampleRate, TARGET_MP3_KBPS);
  const chunkSize = 1152 * 40; // ~1 second of MP3 frames per tick
  const mp3Parts: Uint8Array[] = [];
  const totalSamples = leftPcm.length;

  for (let i = 0; i < totalSamples; i += chunkSize) {
    const end = Math.min(totalSamples, i + chunkSize);
    const leftSlice = leftPcm.subarray(i, end);
    const encoded = rightPcm
      ? encoder.encodeBuffer(leftSlice, rightPcm.subarray(i, end))
      : encoder.encodeBuffer(leftSlice);

    if (encoded.length > 0) {
      mp3Parts.push(new Uint8Array(encoded));
    }

    if (onProgress) {
      const pct = Math.min(95, Math.max(10, Math.round((end / totalSamples) * 90) + 5));
      onProgress(pct);
    }

    // Yield back to browser so animations & UI remain completely smooth
    await new Promise<void>((resolve) => {
      window.setTimeout(resolve, 0);
    });
  }

  const tail = encoder.flush();
  if (tail.length > 0) {
    mp3Parts.push(new Uint8Array(tail));
  }

  onProgress?.(100);
  return new Blob(mp3Parts as BlobPart[], {type: 'audio/mpeg'});
}

function renderFallbackChannels(
  buffer: AudioBuffer,
  safeStart: number,
  outSampleCount: number,
  outRate: number,
  targetChannels: number,
): Float32Array[] {
  const srcRate = buffer.sampleRate;
  const startSample = Math.floor(safeStart * srcRate);
  const ratio = srcRate / outRate;
  const srcChannels = Math.max(1, buffer.numberOfChannels);
  const rendered: Float32Array[] = [];

  for (let ch = 0; ch < targetChannels; ch++) {
    const src = buffer.getChannelData(Math.min(ch, srcChannels - 1));
    const out = new Float32Array(outSampleCount);
    for (let i = 0; i < outSampleCount; i++) {
      const srcPos = startSample + i * ratio;
      const idx0 = Math.min(buffer.length - 1, Math.floor(srcPos));
      const idx1 = Math.min(buffer.length - 1, idx0 + 1);
      const frac = srcPos - Math.floor(srcPos);
      out[i] = src[idx0] + (src[idx1] - src[idx0]) * frac;
    }
    rendered.push(out);
  }

  return rendered;
}

export async function sliceAndEncodeAudio(
  buffer: AudioBuffer,
  startSec: number,
  endSec: number,
  originalFilename: string,
  onProgress?: (percent: number) => void,
): Promise<{file: File; durationSeconds: number}> {
  const safeStart = Math.max(0, Math.min(startSec, buffer.duration));
  const rawEnd = Math.max(safeStart + 0.5, Math.min(endSec, buffer.duration));
  const clampedDuration = Math.min(MAX_TRIM_SECONDS, rawEnd - safeStart);
  const safeEnd = Math.min(buffer.duration, safeStart + clampedDuration);
  const sliceDuration = Math.max(0.5, safeEnd - safeStart);

  // Preserve crisp full-spectrum 44.1 kHz stereo fidelity
  const outRate = Math.min(TARGET_SAMPLE_RATE, Math.max(22050, Math.round(buffer.sampleRate)));
  const targetChannels = Math.min(2, Math.max(1, buffer.numberOfChannels));
  const outSampleCount = Math.max(1, Math.floor(sliceDuration * outRate));

  onProgress?.(4);
  let channelSamples: Float32Array[] | null = null;

  if (typeof window !== 'undefined' && typeof window.OfflineAudioContext !== 'undefined') {
    try {
      const offline = new window.OfflineAudioContext(
        targetChannels,
        outSampleCount,
        outRate,
      );
      const src = offline.createBufferSource();
      src.buffer = buffer;
      src.connect(offline.destination);
      src.start(0, safeStart, sliceDuration);
      const rendered = await offline.startRendering();
      channelSamples = [];
      for (let ch = 0; ch < targetChannels; ch++) {
        channelSamples.push(rendered.getChannelData(ch));
      }
    } catch {
      channelSamples = null;
    }
  }

  if (!channelSamples) {
    channelSamples = renderFallbackChannels(
      buffer,
      safeStart,
      outSampleCount,
      outRate,
      targetChannels,
    );
  }

  // Headroom-aware normalization: gently lift very quiet clips without squashing loud masters
  let peak = 0;
  for (const ch of channelSamples) {
    for (let i = 0; i < ch.length; i++) {
      const abs = Math.abs(ch[i]);
      if (abs > peak) peak = abs;
    }
  }
  const normalizeGain =
    peak > 0.01 && peak < 0.85 ? Math.min(2.2, 0.92 / peak) : 1;

  const leftPcm = floatToInt16Pcm(channelSamples[0], outRate, normalizeGain);
  const rightPcm =
    channelSamples.length > 1
      ? floatToInt16Pcm(channelSamples[1], outRate, normalizeGain)
      : null;

  const baseName =
    originalFilename.replace(/\.[^.]+$/, '').trim().slice(0, 48) || 'aftloz_demo';

  try {
    const mp3Blob = await encodeStereoMp3Async(leftPcm, rightPcm, outRate, onProgress);
    const trimmedFile = new File([mp3Blob], `${baseName}_cut.mp3`, {
      type: 'audio/mpeg',
    });
    return {
      file: trimmedFile,
      durationSeconds: Math.round(sliceDuration * 10) / 10,
    };
  } catch {
    // Graceful stereo WAV fallback if MP3 encoder hits an unexpected edge case
    const wavBuffer = encodeWavFallback(
      rightPcm ? [leftPcm, rightPcm] : [leftPcm],
      outRate,
    );
    onProgress?.(100);
    const trimmedFile = new File([wavBuffer], `${baseName}_cut.wav`, {
      type: 'audio/wav',
    });
    return {
      file: trimmedFile,
      durationSeconds: Math.round(sliceDuration * 10) / 10,
    };
  }
}

export const sliceAndEncodeWav = sliceAndEncodeAudio;
