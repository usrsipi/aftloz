export const MIN_TRIM_SECONDS = 10;
export const MAX_TRIM_SECONDS = 60;
const MAX_OUTPUT_SAMPLE_RATE = 44100;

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
  bars = 96,
): number[] {
  const channel = buffer.getChannelData(0);
  const totalSamples = channel.length;
  if (totalSamples === 0) {
    return Array.from({length: bars}, () => 0.15);
  }

  const samplesPerBar = Math.max(1, Math.floor(totalSamples / bars));
  const rawPeaks: number[] = [];
  let maxPeak = 0.001;

  for (let i = 0; i < bars; i++) {
    const start = i * samplesPerBar;
    const end = Math.min(totalSamples, start + samplesPerBar);
    const step = Math.max(1, Math.floor((end - start) / 64));
    let barPeak = 0;
    for (let j = start; j < end; j += step) {
      const abs = Math.abs(channel[j]);
      if (abs > barPeak) barPeak = abs;
    }
    rawPeaks.push(barPeak);
    if (barPeak > maxPeak) maxPeak = barPeak;
  }

  return rawPeaks.map((p) => {
    const normalized = p / maxPeak;
    return Math.max(0.1, Math.min(1, normalized));
  });
}

export async function decodeAudioForTrim(
  file: File,
): Promise<DecodedAudioForTrim> {
  const AudioCtx = getAudioContextConstructor();
  if (!AudioCtx) {
    throw new Error('Browser audio decoding is not supported on this device.');
  }

  const ctx = new AudioCtx();
  try {
    const arrayBuffer = await file.arrayBuffer();
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const duration = audioBuffer.duration;
    if (!Number.isFinite(duration) || duration <= 0) {
      throw new Error('Decoded audio duration is empty.');
    }
    const peaks = computeWaveformPeaks(audioBuffer, 96);
    return {buffer: audioBuffer, peaks, duration};
  } catch (err) {
    const detail = err instanceof Error ? err.message : '';
    throw new Error(
      detail.includes('supported')
        ? detail
        : 'This device could not decode the full audio file in RAM for trimming. Try an MP3/M4A file or a clip already under 1:00.',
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

export async function sliceAndEncodeWav(
  buffer: AudioBuffer,
  startSec: number,
  endSec: number,
  originalFilename: string,
): Promise<{file: File; durationSeconds: number}> {
  const safeStart = Math.max(0, Math.min(startSec, buffer.duration));
  const rawEnd = Math.max(safeStart + 0.5, Math.min(endSec, buffer.duration));
  const clampedDuration = Math.min(MAX_TRIM_SECONDS, rawEnd - safeStart);
  const safeEnd = Math.min(buffer.duration, safeStart + clampedDuration);

  const srcRate = buffer.sampleRate;
  const outRate = Math.min(srcRate, MAX_OUTPUT_SAMPLE_RATE);
  const numChannels = Math.min(2, Math.max(1, buffer.numberOfChannels));

  const startSample = Math.floor(safeStart * srcRate);
  const srcSampleCount = Math.max(1, Math.floor((safeEnd - safeStart) * srcRate));
  const outSampleCount = Math.max(
    1,
    Math.floor((srcSampleCount * outRate) / srcRate),
  );

  const bytesPerSample = 2; // 16-bit PCM
  const dataByteLength = outSampleCount * numChannels * bytesPerSample;
  const wavBuffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(wavBuffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM fmt chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, outRate, true);
  view.setUint32(28, outRate * numChannels * bytesPerSample, true);
  view.setUint16(32, numChannels * bytesPerSample, true);
  view.setUint16(34, 16, true); // bits per sample
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataByteLength, true);

  const channels: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch++) {
    channels.push(buffer.getChannelData(ch));
  }

  let offset = 44;
  const ratio = srcRate / outRate;

  for (let i = 0; i < outSampleCount; i++) {
    const srcPos = startSample + i * ratio;
    const idx0 = Math.min(buffer.length - 1, Math.floor(srcPos));
    const idx1 = Math.min(buffer.length - 1, idx0 + 1);
    const frac = srcPos - Math.floor(srcPos);

    for (let ch = 0; ch < numChannels; ch++) {
      const chData = channels[ch];
      const sample = chData[idx0] + (chData[idx1] - chData[idx0]) * frac;
      const clamped = Math.max(-1, Math.min(1, sample));
      view.setInt16(
        offset,
        clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff,
        true,
      );
      offset += 2;
    }
  }

  const baseName =
    originalFilename.replace(/\.[^.]+$/, '').trim().slice(0, 48) || 'aftloz_demo';
  const trimmedFile = new File([wavBuffer], `${baseName}_cut.wav`, {
    type: 'audio/wav',
  });

  return {
    file: trimmedFile,
    durationSeconds: Math.round((safeEnd - safeStart) * 10) / 10,
  };
}
