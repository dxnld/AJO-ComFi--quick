// Synthesized AJO ComFi incoming ringtone & outgoing ringback tones via Web Audio API.

type ActiveToneMode = 'none' | 'incoming' | 'outgoing';

let audioCtx: AudioContext | null = null;
let loopTimer: number | null = null;
let mode: ActiveToneMode = 'none';
let muted = false;
let globalUnlockBound = false;
let audioUnlocked = false;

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

function primeSilentBuffer(ctx: AudioContext) {
  try {
    const buffer = ctx.createBuffer(1, 1, 22050);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.start(0);
    audioUnlocked = ctx.state === 'running';
  } catch {
    // Ignore if blocked before gesture
  }
}

export function initCallAudioUnlock() {
  if (globalUnlockBound || typeof window === 'undefined') return;
  globalUnlockBound = true;

  const unlock = () => {
    const ctx = getContext();
    if (!ctx) return;
    const finish = () => {
      primeSilentBuffer(ctx);
      audioUnlocked = ctx.state === 'running';
      if (mode === 'incoming') playIncomingPattern();
      else if (mode === 'outgoing') playOutgoingPattern();
    };
    if (ctx.state === 'suspended') {
      ctx.resume().then(finish).catch(() => {});
    } else {
      finish();
    }
  };

  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('touchstart', unlock, { passive: true });
  window.addEventListener('keydown', unlock, { passive: true });
}

export function isCallAudioUnlocked(): boolean {
  return audioUnlocked || audioCtx?.state === 'running';
}

function playToneBurst(
  freqs: number[],
  startOffsetSec: number,
  durationSec: number,
  peakGain: number,
  wave: OscillatorType = 'triangle',
) {
  if (muted) return;
  const ctx = getContext();
  if (!ctx || ctx.state !== 'running') return;

  const t0 = ctx.currentTime + startOffsetSec;
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.0001, t0);
  master.gain.exponentialRampToValueAtTime(peakGain, t0 + 0.02);
  master.gain.setValueAtTime(
    peakGain,
    Math.max(t0 + 0.03, t0 + durationSec - 0.04),
  );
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
    audioUnlocked = true;
    // Crisp, recognizable AJO ComFi incoming ring cadence
    playToneBurst([587.33, 739.99], 0.0, 0.22, 0.2, 'triangle');
    playToneBurst([739.99, 880.0], 0.25, 0.26, 0.22, 'triangle');
    playToneBurst([587.33, 739.99], 0.65, 0.22, 0.2, 'triangle');
    playToneBurst([739.99, 880.0], 0.9, 0.3, 0.22, 'triangle');
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate([220, 100, 260]);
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
    audioUnlocked = true;
    // Standard ringback cadence (440Hz + 480Hz)
    playToneBurst([440, 480], 0.0, 0.95, 0.095, 'sine');
  };

  if (ctx.state === 'suspended') {
    ctx.resume().then(emit).catch(() => {});
  } else {
    emit();
  }
}

export function startIncomingRingtone() {
  stopCallTones();
  mode = 'incoming';
  muted = false;
  initCallAudioUnlock();
  playIncomingPattern();
  if (typeof window !== 'undefined') {
    loopTimer = window.setInterval(() => {
      if (mode === 'incoming') {
        playIncomingPattern();
      }
    }, 2200);
  }
}

export function startOutgoingRingback() {
  stopCallTones();
  mode = 'outgoing';
  muted = false;
  initCallAudioUnlock();
  playOutgoingPattern();
  if (typeof window !== 'undefined') {
    loopTimer = window.setInterval(() => {
      if (mode === 'outgoing') {
        playOutgoingPattern();
      }
    }, 3400);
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
