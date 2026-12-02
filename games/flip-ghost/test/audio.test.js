// Tests for public/src/audio.js: sound is off until M, and synthesis uses Web Audio (R8.5).
import { describe, it, expect } from 'vitest';
import { createAudio } from '../public/src/audio.js';

// A fake AudioContext that records how many oscillators were started.
function fakeAudioEnv() {
  const started = [];
  class FakeContext {
    constructor() {
      this.state = 'running';
      this.currentTime = 0;
      this.destination = {};
    }
    createOscillator() {
      return {
        type: 'sine',
        frequency: { setValueAtTime() {}, linearRampToValueAtTime() {} },
        connect() {},
        start: () => started.push(true),
        stop() {},
      };
    }
    createGain() {
      return {
        gain: { setValueAtTime() {}, linearRampToValueAtTime() {} },
        connect() {},
      };
    }
  }
  const made = { count: 0 };
  class CountedContext extends FakeContext {
    constructor() {
      super();
      made.count += 1;
    }
  }
  return { env: { AudioContext: CountedContext }, made, started };
}

describe('audio', () => {
  it('is off until toggled on, and plays nothing before then', () => {
    const { env, made, started } = fakeAudioEnv();
    const audio = createAudio(env);
    expect(audio.isOn()).toBe(false);
    audio.play('flip');
    expect(started).toHaveLength(0);
    expect(made.count).toBe(0);
  });

  it('toggle turns sound on, builds the context and plays a sound', () => {
    const { env, made, started } = fakeAudioEnv();
    const audio = createAudio(env);
    expect(audio.toggle()).toBe(true);
    expect(audio.isOn()).toBe(true);
    expect(made.count).toBe(1);
    audio.play('flip');
    expect(started.length).toBeGreaterThan(0);
  });

  it('toggling again turns sound off and silences play()', () => {
    const { env, started } = fakeAudioEnv();
    const audio = createAudio(env);
    audio.toggle();
    expect(audio.toggle()).toBe(false);
    const before = started.length;
    audio.play('crash');
    expect(started.length).toBe(before);
  });

  it('ignores unknown sound names', () => {
    const { env, started } = fakeAudioEnv();
    const audio = createAudio(env);
    audio.toggle();
    audio.play('nope');
    expect(started).toHaveLength(0);
  });

  it('does nothing when no AudioContext exists', () => {
    const audio = createAudio({});
    expect(audio.toggle()).toBe(true);
    expect(() => audio.play('score')).not.toThrow();
  });
});
