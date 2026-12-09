/**
 * Every sound in the game is synthesised at runtime — no audio files, no
 * network requests, no licensing. The whole kit is a noise buffer plus three
 * oscillators, which is enough for a slap, a block, a whoosh and a verdict.
 */

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;
let muted = false;

const ensure = (): AudioContext | null => {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = 0.85;
    master.connect(ctx.destination);

    const frames = Math.floor(ctx.sampleRate * 0.9);
    noise = ctx.createBuffer(1, frames, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < frames; i++) data[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
};

/** Browsers require a gesture before audio starts; call this from a click. */
export const unlockAudio = (): void => { ensure(); };
export const setMuted = (value: boolean): void => {
  muted = value;
  if (master && ctx) master.gain.setTargetAtTime(value ? 0 : 0.85, ctx.currentTime, 0.02);
};
export const isMuted = (): boolean => muted;

const noiseBurst = (ac: AudioContext, opts: {
  when: number; duration: number; gain: number; type: BiquadFilterType;
  from: number; to: number; q?: number; attack?: number;
}): void => {
  const src = ac.createBufferSource();
  src.buffer = noise;
  src.playbackRate.value = 1 + Math.random() * 0.15;
  const filter = ac.createBiquadFilter();
  filter.type = opts.type;
  filter.Q.value = opts.q ?? 0.9;
  filter.frequency.setValueAtTime(opts.from, opts.when);
  filter.frequency.exponentialRampToValueAtTime(Math.max(60, opts.to), opts.when + opts.duration);
  const gain = ac.createGain();
  const attack = opts.attack ?? 0.004;
  gain.gain.setValueAtTime(0.0001, opts.when);
  gain.gain.linearRampToValueAtTime(opts.gain, opts.when + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, opts.when + opts.duration);
  src.connect(filter).connect(gain).connect(master!);
  src.start(opts.when);
  src.stop(opts.when + opts.duration + 0.05);
};

const tone = (ac: AudioContext, opts: {
  when: number; duration: number; gain: number; from: number; to: number;
  type?: OscillatorType; glideCurve?: 'lin' | 'exp';
}): void => {
  const osc = ac.createOscillator();
  osc.type = opts.type ?? 'sine';
  osc.frequency.setValueAtTime(opts.from, opts.when);
  if (opts.glideCurve === 'lin') osc.frequency.linearRampToValueAtTime(opts.to, opts.when + opts.duration);
  else osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.to), opts.when + opts.duration);
  const gain = ac.createGain();
  gain.gain.setValueAtTime(0.0001, opts.when);
  gain.gain.linearRampToValueAtTime(opts.gain, opts.when + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, opts.when + opts.duration);
  osc.connect(gain).connect(master!);
  osc.start(opts.when);
  osc.stop(opts.when + opts.duration + 0.05);
};

export const sfx = {
  /** Held wind-up: a rising sine that reports charge without being annoying. */
  windup(charges: number): void {
    const ac = ensure();
    if (!ac) return;
    tone(ac, { when: ac.currentTime, duration: 0.09, gain: 0.035, from: 180 + charges * 14, to: 220 + charges * 16, type: 'triangle' });
  },
  whoosh(loaded: boolean): void {
    const ac = ensure();
    if (!ac) return;
    const now = ac.currentTime;
    noiseBurst(ac, { when: now, duration: loaded ? 0.2 : 0.14, gain: 0.12, type: 'bandpass', from: 2100, to: 420, q: 1.4, attack: 0.02 });
  },
  slap(loaded: boolean): void {
    const ac = ensure();
    if (!ac) return;
    const now = ac.currentTime;
    noiseBurst(ac, { when: now, duration: 0.13, gain: loaded ? 0.5 : 0.34, type: 'lowpass', from: 5200, to: 620, q: 0.7 });
    tone(ac, { when: now, duration: 0.16, gain: loaded ? 0.42 : 0.26, from: loaded ? 190 : 230, to: 54, type: 'sine' });
    tone(ac, { when: now, duration: 0.05, gain: 0.14, from: 1500, to: 900, type: 'square' });
  },
  block(): void {
    const ac = ensure();
    if (!ac) return;
    const now = ac.currentTime;
    noiseBurst(ac, { when: now, duration: 0.09, gain: 0.3, type: 'bandpass', from: 900, to: 300, q: 2.2 });
    tone(ac, { when: now, duration: 0.12, gain: 0.2, from: 120, to: 70, type: 'triangle' });
  },
  whiff(): void {
    const ac = ensure();
    if (!ac) return;
    noiseBurst(ac, { when: ac.currentTime, duration: 0.22, gain: 0.16, type: 'highpass', from: 700, to: 2400, q: 0.6, attack: 0.03 });
  },
  foul(): void {
    const ac = ensure();
    if (!ac) return;
    const now = ac.currentTime;
    [0, 0.09, 0.18].forEach((offset, i) => {
      tone(ac, { when: now + offset, duration: 0.1, gain: 0.16, from: 300 - i * 40, to: 150, type: 'sawtooth' });
    });
  },
  win(): void {
    const ac = ensure();
    if (!ac) return;
    const now = ac.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      tone(ac, { when: now + i * 0.085, duration: 0.3, gain: 0.16, from: f, to: f, type: 'triangle' });
    });
  },
  lose(): void {
    const ac = ensure();
    if (!ac) return;
    const now = ac.currentTime;
    [392, 329.63, 261.63].forEach((f, i) => {
      tone(ac, { when: now + i * 0.11, duration: 0.32, gain: 0.16, from: f, to: f * 0.98, type: 'sine' });
    });
  },
  ui(): void {
    const ac = ensure();
    if (!ac) return;
    tone(ac, { when: ac.currentTime, duration: 0.05, gain: 0.05, from: 880, to: 1240, type: 'sine' });
  },
};

export type Sfx = typeof sfx;
