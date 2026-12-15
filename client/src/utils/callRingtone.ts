// Synthesized AJO ComFi incoming ringtone & outgoing ringback tones via Web Audio API.

type ActiveToneMode = 'none' | 'incoming' | 'outgoing';

let audioCtx: AudioContext | null = null;
let loopTimer: number | null = null;
let mode: ActiveToneMode = 'none';
let muted = false;
let unlockBound = false;

function getContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx || audioCtx.state === 'closed') {
    audioCtx = new Ctx();
  }
  return audioCtx;
}

function playToneBurst(
  freqs: number[],
  startOffsetSec: number,
  durationSec: number,
  peakGain: number,
  wave: OscillatorType = 'sine',
) {
  if (muted) return;
  const ctx = getContext();
  if (!ctx || ctx.state !== 'running') return;

  const t0 = ctx.currentTime + startOffsetSec;
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.0001, t0);
  master.gain.exponentialRampToValueAtTime(peakGain, t0 + 0.025);
  master.gain.setValueAtTime(peakGain, Math.max(t0 + 0.03, t0 + durationSec - 0.05));
  master.gain.exponentialRampToValueAtTime(0.0001, t0 + durationSec);
  master.connect(ctx.destination);

  for (const freq of freqs) {
    const osc = ctx.createOscillator();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, t0);
    osc.connect(master);
    osc.start(t0);
    osc.stop(t0 + durationSec + 0.02);
  }
}

function playIncomingPattern() {
  if (mode !== 'incoming' || muted) return;
  const ctx = getContext();
  if (!ctx) return;

  const emit = () => {
    if (mode !== 'incoming' || muted) return;
    // Warm double-ring chord (C5 + E5 followed by E5 + G5)
    playToneBurst([523.25, 659.25], 0.0, 0.24, 0.075, 'triangle');
    playToneBurst([659.25, 783.99], 0.28, 0.3, 0.08, 'triangle');
    playToneBurst([523.25, 659.25], 0.72, 0.24, 0.07, 'triangle');
    playToneBurst([659.25, 783.99], 1.0, 0.34, 0.075, 'triangle');
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate([180, 90, 220]);
      } catch {
        // Ignore browsers blocking vibration
      }
    }
  };

  if (ctx.state === 'suspended') {
    ctx.resume().then(emit).catch(() => {});
  } else {
    emit();
  }
}

function playOutgoingPattern() {
  if (mode !== 'outgoing' || muted) return;
  const ctx = getContext();
  if (!ctx) return;

  const emit = () => {
    if (mode !== 'outgoing' || muted) return;
    // Gentle standard ringback (440Hz + 480Hz)
    playToneBurst([440, 480], 0.0, 0.95, 0.035, 'sine');
  };

  if (ctx.state === 'suspended') {
    ctx.resume().then(emit).catch(() => {});
  } else {
    emit();
  }
}

function ensureInteractionUnlock() {
  if (unlockBound || typeof window === 'undefined') return;
  unlockBound = true;
  const unlock = () => {
    if (mode === 'none') return;
    const ctx = getContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx
        .resume()
        .then(() => {
          if (mode === 'incoming') playIncomingPattern();
          else if (mode === 'outgoing') playOutgoingPattern();
        })
        .catch(() => {});
    }
  };
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock, { passive: true });
}

export function startIncomingRingtone() {
  stopCallTones();
  mode = 'incoming';
  muted = false;
  ensureInteractionUnlock();
  playIncomingPattern();
  if (typeof window !== 'undefined') {
    loopTimer = window.setInterval(() => {
      if (mode === 'incoming') {
        playIncomingPattern();
      }
    }, 2600);
  }
}

export function startOutgoingRingback() {
  stopCallTones();
  mode = 'outgoing';
  muted = false;
  ensureInteractionUnlock();
  playOutgoingPattern();
  if (typeof window !== 'undefined') {
    loopTimer = window.setInterval(() => {
      if (mode === 'outgoing') {
        playOutgoingPattern();
      }
    }, 3600);
  }
}

export function setRingtoneMuted(nextMuted: boolean) {
  muted = nextMuted;
  if (!nextMuted && mode === 'incoming') {
    playIncomingPattern();
  }
}

export function stopCallTones() {
  mode = 'none';
  if (loopTimer !== null && typeof window !== 'undefined') {
    window.clearInterval(loopTimer);
    loopTimer = null;
  }
}
