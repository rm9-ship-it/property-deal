/**
 * Synthesised sound effects (Web Audio): no audio files, so nothing to license or download.
 * Every sound is a few short oscillator notes with a quick envelope.
 */

export type SoundName = 'draw' | 'place' | 'bank' | 'coin' | 'action' | 'steal' | 'noway' | 'alert' | 'turn' | 'win' | 'lose' | 'error' | 'tick';

const MUTE_KEY = 'pd:muted';

let ctx: AudioContext | null = null;
let muted = readMuted();

function readMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

export function isMuted(): boolean {
  return muted;
}

export function setMuted(value: boolean): void {
  muted = value;
  try {
    localStorage.setItem(MUTE_KEY, value ? '1' : '0');
  } catch {
    // Private mode: the setting just won't persist.
  }
}

function audio(): AudioContext | null {
  if (typeof window === 'undefined' || !('AudioContext' in window)) return null;
  ctx ??= new AudioContext();
  // Browsers start the context suspended until a user gesture; resume quietly when we can.
  if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
  return ctx;
}

/** Unlock audio on the first tap or key press (autoplay policy). */
export function unlockAudioOnGesture(): void {
  const unlock = () => {
    audio();
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);
}

interface Note {
  /** Frequency in Hz. */
  f: number;
  /** Start offset in seconds. */
  at: number;
  /** Duration in seconds. */
  d: number;
  type?: OscillatorType;
  gain?: number;
  /** Slide to this frequency over the note. */
  to?: number;
}

const SOUNDS: Record<SoundName, Note[]> = {
  draw: [
    { f: 520, at: 0, d: 0.06, type: 'triangle', gain: 0.18 },
    { f: 660, at: 0.06, d: 0.07, type: 'triangle', gain: 0.18 },
  ],
  place: [{ f: 300, at: 0, d: 0.09, type: 'triangle', gain: 0.25, to: 220 }],
  bank: [
    { f: 880, at: 0, d: 0.06, type: 'square', gain: 0.07 },
    { f: 1320, at: 0.05, d: 0.12, type: 'square', gain: 0.06 },
  ],
  coin: [
    { f: 988, at: 0, d: 0.08, type: 'square', gain: 0.06 },
    { f: 1319, at: 0.08, d: 0.18, type: 'square', gain: 0.06 },
  ],
  action: [
    { f: 392, at: 0, d: 0.08, type: 'sawtooth', gain: 0.08 },
    { f: 523, at: 0.07, d: 0.08, type: 'sawtooth', gain: 0.08 },
    { f: 659, at: 0.14, d: 0.12, type: 'sawtooth', gain: 0.08 },
  ],
  steal: [{ f: 700, at: 0, d: 0.22, type: 'sawtooth', gain: 0.08, to: 180 }],
  noway: [
    { f: 220, at: 0, d: 0.12, type: 'square', gain: 0.1 },
    { f: 165, at: 0.12, d: 0.22, type: 'square', gain: 0.1 },
  ],
  alert: [
    { f: 784, at: 0, d: 0.1, type: 'triangle', gain: 0.22 },
    { f: 784, at: 0.16, d: 0.1, type: 'triangle', gain: 0.22 },
  ],
  turn: [
    { f: 523, at: 0, d: 0.1, type: 'triangle', gain: 0.2 },
    { f: 659, at: 0.1, d: 0.1, type: 'triangle', gain: 0.2 },
    { f: 784, at: 0.2, d: 0.18, type: 'triangle', gain: 0.2 },
  ],
  win: [
    { f: 523, at: 0, d: 0.14, type: 'triangle', gain: 0.22 },
    { f: 659, at: 0.14, d: 0.14, type: 'triangle', gain: 0.22 },
    { f: 784, at: 0.28, d: 0.14, type: 'triangle', gain: 0.22 },
    { f: 1047, at: 0.42, d: 0.45, type: 'triangle', gain: 0.22 },
  ],
  lose: [
    { f: 392, at: 0, d: 0.2, type: 'triangle', gain: 0.2 },
    { f: 330, at: 0.2, d: 0.2, type: 'triangle', gain: 0.2 },
    { f: 262, at: 0.4, d: 0.45, type: 'triangle', gain: 0.2 },
  ],
  error: [{ f: 140, at: 0, d: 0.16, type: 'square', gain: 0.08 }],
  tick: [{ f: 1200, at: 0, d: 0.03, type: 'square', gain: 0.04 }],
};

export function playSound(name: SoundName): void {
  if (muted) return;
  const ac = audio();
  if (!ac || ac.state !== 'running') return;
  const t0 = ac.currentTime + 0.01;
  for (const n of SOUNDS[name]) {
    const osc = ac.createOscillator();
    const amp = ac.createGain();
    osc.type = n.type ?? 'sine';
    osc.frequency.setValueAtTime(n.f, t0 + n.at);
    if (n.to) osc.frequency.exponentialRampToValueAtTime(n.to, t0 + n.at + n.d);
    const peak = n.gain ?? 0.15;
    amp.gain.setValueAtTime(0.0001, t0 + n.at);
    amp.gain.exponentialRampToValueAtTime(peak, t0 + n.at + 0.01);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + n.at + n.d);
    osc.connect(amp).connect(ac.destination);
    osc.start(t0 + n.at);
    osc.stop(t0 + n.at + n.d + 0.02);
  }
}
