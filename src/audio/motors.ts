import type { QuadState } from '../types';

const MAX_GAIN = 0.18;
const FULL_OMEGA = 4200;
const FREQ_MIN = 80;
const FREQ_MAX = 2000;

interface AudioHost {
  AudioContext?: new () => AudioContext;
  webkitAudioContext?: new () => AudioContext;
}

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function finite(value: number, fallback = 0): number {
  return Number.isFinite(value) ? value : fallback;
}

/** Called from resume() only. Importing this module does not touch audio APIs. */
function lookupAudioContext(): (new () => AudioContext) | null {
  try {
    const read = (host: object): (new () => AudioContext) | null => {
      const scope = host as AudioHost;
      if (typeof scope.AudioContext === 'function') return scope.AudioContext;
      if (typeof scope.webkitAudioContext === 'function') return scope.webkitAudioContext;
      return null;
    };
    if (typeof window !== 'undefined') {
      const fromWindow = read(window);
      if (fromWindow) return fromWindow;
    }
    return read(globalThis);
  } catch {
    return null;
  }
}

function unblock(audio: AudioContext): void {
  try {
    const state = audio.state as string;
    if (state !== 'suspended' && state !== 'interrupted') return;
    const pending = audio.resume();
    void pending.catch(() => undefined);
  } catch {
    // A blocked or missing resume must not escape the gesture handler.
  }
}

function buildGraph(audio: AudioContext): { filter: BiquadFilterNode; gain: GainNode } {
  const rate = Number.isFinite(audio.sampleRate) && audio.sampleRate > 0 ? audio.sampleRate : 44100;
  const frames = Math.max(1, Math.floor(rate));
  const buffer = audio.createBuffer(1, frames, rate);
  const noise = buffer.getChannelData(0);
  for (let i = 0; i < noise.length; i += 1) noise[i] = Math.random() * 2 - 1;
  const fade = Math.min(256, Math.floor(noise.length / 8));
  for (let i = 0; i < fade; i += 1) {
    const edge = i / fade;
    noise[i] *= edge;
    noise[noise.length - 1 - i] *= edge;
  }

  const source = audio.createBufferSource();
  source.buffer = buffer;
  source.loop = true;

  const filter = audio.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 140;
  filter.Q.value = 0.7;

  const gain = audio.createGain();
  gain.gain.value = 0;

  source.connect(filter);
  filter.connect(gain);
  gain.connect(audio.destination);
  source.start();
  return { filter, gain };
}

export function createMotorAudio(): {
  resume(): void;
  update(state: QuadState, throttle: number): void;
} {
  let context: AudioContext | null = null;
  let filter: BiquadFilterNode | null = null;
  let gain: GainNode | null = null;

  return {
    resume(): void {
      try {
        if (context === null) {
          const Ctor = lookupAudioContext();
          if (Ctor === null) return;
          context = new Ctor();
        }
        unblock(context);
        if (filter === null || gain === null) {
          const graph = buildGraph(context);
          filter = graph.filter;
          gain = graph.gain;
        }
      } catch {
        // Constructor, resume, or graph setup failed. Stay silent.
      }
    },

    update(state: QuadState, throttle: number): void {
      try {
        if (context === null || filter === null || gain === null) return;
        const now = Number.isFinite(context.currentTime) ? context.currentTime : 0;
        if (!state.armed || state.crashed) {
          gain.gain.setTargetAtTime(0, now, 0.03);
          return;
        }

        const omega = state.motorOmega;
        const avg =
          (Math.abs(finite(omega[0])) +
            Math.abs(finite(omega[1])) +
            Math.abs(finite(omega[2])) +
            Math.abs(finite(omega[3]))) /
          4;
        // Rotational frequency is the main signal. Throttle only scales level.
        const freq = clamp(avg / (2 * Math.PI), FREQ_MIN, FREQ_MAX);
        const spin = clamp(avg / FULL_OMEGA, 0, 1);
        const thr = clamp(finite(throttle), 0, 1);
        const level = Math.min(MAX_GAIN, spin * (0.55 + 0.45 * thr) * MAX_GAIN);
        filter.frequency.setTargetAtTime(freq, now, 0.05);
        gain.gain.setTargetAtTime(level, now, 0.04);
      } catch {
        // Never throw out of the sim loop.
      }
    },
  };
}
