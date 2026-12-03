let lastPlayedMs = 0;

export function playRewardSound(variant: 'achievement' | 'trade' = 'achievement'): void {
  if (typeof window === 'undefined') return;
  const nowMs = Date.now();
  if (nowMs - lastPlayedMs < 800) return;
  lastPlayedMs = nowMs;

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as {webkitAudioContext?: typeof AudioContext})
      .webkitAudioContext;
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    const notes =
      variant === 'trade'
        ? [523.25, 659.25, 783.99, 1046.5] // C5 -> E5 -> G5 -> C6
        : [587.33, 739.99, 880.0]; // D5 -> F#5 -> A5

    const startTime = ctx.currentTime + 0.02;

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx === notes.length - 1 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, startTime + idx * 0.075);

      gain.gain.setValueAtTime(0.0001, startTime + idx * 0.075);
      gain.gain.exponentialRampToValueAtTime(0.09, startTime + idx * 0.075 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + idx * 0.075 + 0.34);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startTime + idx * 0.075);
      osc.stop(startTime + idx * 0.075 + 0.36);
    });

    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 900);
  } catch {
    // Ignore autoplay/device AudioContext restrictions gracefully
  }
}
