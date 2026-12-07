/**
 * Paper sound effects, made in code with Web Audio (no audio files: nothing
 * to download or license). Devvit's rules on sound: play only after a user
 * action (every sound here follows a tap, drag or key), offer a mute button
 * (game header), and go quiet when the post scrolls away or the tab hides.
 * Only the expanded game makes sounds, never the feed card.
 * Never throws: sound is a bonus.
 */

/** Overall loudness: these are small paper noises, not a soundtrack. */
const MASTER = 0.55;

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;
let muted = false;

/** The audio context, created on the first sound (inside the tap that caused it). */
const audio = (): AudioContext | null => {
  if (muted || document.hidden) return null;
  try {
    if (!ctx) {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = MASTER;
      master.connect(ctx.destination);
      // One second of white noise: paper sounds are filtered noise.
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
    return ctx;
  } catch {
    return null;
  }
};

if (typeof document !== 'undefined') {
  // Scrolled away, app switched, tab hidden: stop at once.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && ctx) void ctx.suspend().catch(() => undefined);
  });
}

/** Mute or unmute every sound (the header button; remembered per account). */
export const setMuted = (value: boolean): void => {
  muted = value;
  if (muted && ctx) void ctx.suspend().catch(() => undefined);
};

/**
 * Filtered noise whose pitch slides from `from` to `to` Hz: a rustle or
 * swish. `at` is a delay in seconds.
 */
const rustle = (opts: {
  from: number;
  to: number;
  length: number;
  gain: number;
  at?: number;
  q?: number;
}) => {
  const ac = audio();
  if (!ac || !master || !noise) return;
  const start = ac.currentTime + (opts.at ?? 0);
  const end = start + opts.length;
  const source = ac.createBufferSource();
  source.buffer = noise;
  // Start somewhere random in the noise so repeats don't sound identical.
  const offset = Math.random() * (noise.duration - opts.length - 0.05);
  const filter = ac.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.value = opts.q ?? 1.2;
  filter.frequency.setValueAtTime(opts.from, start);
  filter.frequency.exponentialRampToValueAtTime(opts.to, end);
  const gain = ac.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(
    opts.gain,
    start + Math.min(0.03, opts.length / 3)
  );
  gain.gain.exponentialRampToValueAtTime(0.0001, end);
  source.connect(filter).connect(gain).connect(master);
  source.start(start, Math.max(0, offset), opts.length + 0.05);
};

/** A short tone that fades out: a bell note or a soft thud. */
const tone = (opts: {
  freq: number;
  to?: number;
  length: number;
  gain: number;
  at?: number;
  type?: OscillatorType;
}) => {
  const ac = audio();
  if (!ac || !master) return;
  const start = ac.currentTime + (opts.at ?? 0);
  const end = start + opts.length;
  const osc = ac.createOscillator();
  osc.type = opts.type ?? 'sine';
  osc.frequency.setValueAtTime(opts.freq, start);
  if (opts.to) osc.frequency.exponentialRampToValueAtTime(opts.to, end);
  const gain = ac.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(opts.gain, start + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, end);
  osc.connect(gain).connect(master);
  osc.start(start);
  osc.stop(end + 0.02);
};

export const sfx = {
  /** A crease is picked: a small dry paper tick. */
  select: () =>
    rustle({ from: 2600, to: 2200, length: 0.035, gain: 0.35, q: 4 }),

  /**
   * A fold (420 ms animation): the flap swishes over, then the crease is
   * pressed flat with a soft thud as it lands.
   */
  fold: () => {
    rustle({ from: 700, to: 3200, length: 0.3, gain: 0.5 });
    rustle({ from: 1800, to: 1200, length: 0.06, gain: 0.3, at: 0.36, q: 2 });
    tone({ freq: 150, to: 70, length: 0.09, gain: 0.35, at: 0.37 });
  },

  /** Undo: the fold lifted back, a shorter swish going down. */
  undo: () => rustle({ from: 3000, to: 800, length: 0.2, gain: 0.35 }),

  /** Reset: the sheet unfolded flat, two quick swishes. */
  reset: () => {
    rustle({ from: 2800, to: 900, length: 0.16, gain: 0.3 });
    rustle({ from: 2400, to: 700, length: 0.2, gain: 0.3, at: 0.12 });
  },

  /** Flip over: the sheet turned on the table, one soft low swish. */
  flip: () => rustle({ from: 500, to: 1400, length: 0.22, gain: 0.3, q: 0.8 }),

  /** The sheet matches: a short rising three-note chime. */
  match: () => {
    [1047, 1319, 1568].forEach((freq, i) => {
      tone({ freq, length: 0.6, gain: 0.14, at: i * 0.09, type: 'triangle' });
      tone({ freq: freq * 2, length: 0.35, gain: 0.04, at: i * 0.09 });
    });
  },
};
