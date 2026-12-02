// Synthesised sound for Flip Ghost, made with Web Audio oscillators.
// No sound files are shipped. Sound is off until the player presses M.
// When AudioContext does not exist, every call is a no-op.

const SOUNDS = Object.freeze(['flip', 'score', 'phaseStart', 'phaseEnd', 'crash']);

/**
 * Creates the sound controller. The AudioContext is built on the first toggle
 * on, because browsers only allow audio after a user gesture.
 * @param {object} [env]
 * @param {new () => AudioContext} [env.AudioContext] constructor; defaults to the global one
 * @returns {{ toggle: () => boolean, isOn: () => boolean, play: (kind: string) => void }}
 *   toggle() flips sound on or off and returns the new state.
 *   play(kind) plays one of: flip, score, phaseStart, phaseEnd, crash.
 */
export function createAudio(env = globalThis) {
  const Ctor = env.AudioContext || env.webkitAudioContext || null;
  let ctx = null;
  let on = false;

  function ensureContext() {
    if (!Ctor) return null;
    if (!ctx) {
      try {
        ctx = new Ctor();
      } catch {
        ctx = null;
      }
    }
    if (ctx && ctx.state === 'suspended') ctx.resume?.();
    return ctx;
  }

  // One oscillator note with a short linear fade so it does not click.
  function tone(c, { type, from, to = from, start, dur, gain }) {
    const osc = c.createOscillator();
    const amp = c.createGain();
    const t0 = c.currentTime + start;
    osc.type = type;
    osc.frequency.setValueAtTime(from, t0);
    if (to !== from) osc.frequency.linearRampToValueAtTime(to, t0 + dur);
    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.linearRampToValueAtTime(gain, t0 + 0.01);
    amp.gain.linearRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(amp);
    amp.connect(c.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  const RECIPES = {
    flip: (c) => tone(c, { type: 'sine', from: 520, to: 380, start: 0, dur: 0.09, gain: 0.12 }),
    score: (c) => {
      tone(c, { type: 'triangle', from: 880, start: 0, dur: 0.08, gain: 0.12 });
      tone(c, { type: 'triangle', from: 1320, start: 0.08, dur: 0.12, gain: 0.12 });
    },
    phaseStart: (c) => tone(c, { type: 'sawtooth', from: 300, to: 900, start: 0, dur: 0.4, gain: 0.08 }),
    phaseEnd: (c) => tone(c, { type: 'sawtooth', from: 900, to: 300, start: 0, dur: 0.4, gain: 0.08 }),
    crash: (c) => tone(c, { type: 'sawtooth', from: 160, to: 40, start: 0, dur: 0.5, gain: 0.2 }),
  };

  return {
    toggle() {
      on = !on;
      if (on) ensureContext();
      return on;
    },

    isOn() {
      return on;
    },

    play(kind) {
      if (!on || !SOUNDS.includes(kind)) return;
      const c = ensureContext();
      if (!c) return;
      RECIPES[kind](c);
    },
  };
}
