// Tests for public/src/input.js: key mapping per game mode (R6.1 to R6.3)
// and visibility pause (R6.4).
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { attachInput } from '../public/src/input.js';

// A keydown event with the given code. Event targets keep the real tagName check off.
function keyEvent(code) {
  const e = new Event('keydown');
  e.code = code;
  e.repeat = false;
  return e;
}

describe('input: Escape and Enter by mode', () => {
  let keyTarget;
  let mode;
  let handlers;
  let dispose;

  beforeEach(() => {
    keyTarget = new EventTarget();
    mode = 'ready';
    handlers = {
      onPause: vi.fn(),
      onResume: vi.fn(),
      onRestart: vi.fn(),
      onFlip: vi.fn(),
    };
    dispose = attachInput({ keyTarget, getMode: () => mode }, handlers);
  });

  afterEach(() => dispose());

  const cases = [
    // [mode, key, expected callback or null]
    ['ready', 'Escape', null],
    ['ready', 'Enter', null],
    ['playing', 'Escape', 'onPause'],
    ['playing', 'Enter', 'onPause'],
    ['paused', 'Escape', 'onResume'],
    ['paused', 'Enter', 'onResume'],
    ['gameover', 'Escape', null],
    ['gameover', 'Enter', 'onRestart'],
  ];

  for (const [m, key, expected] of cases) {
    it(`${key} in ${m} calls ${expected ?? 'nothing'}`, () => {
      mode = m;
      keyTarget.dispatchEvent(keyEvent(key));
      for (const name of ['onPause', 'onResume', 'onRestart']) {
        const want = name === expected;
        if (want) expect(handlers[name]).toHaveBeenCalledTimes(1);
        else expect(handlers[name]).not.toHaveBeenCalled();
      }
    });
  }

  it('Space flips in ready, playing and paused, and restarts in gameover (R6.3)', () => {
    handlers.onPower = vi.fn();
    handlers.onMute = vi.fn();
    dispose();
    dispose = attachInput({ keyTarget, getMode: () => mode }, handlers);
    for (const m of ['ready', 'playing', 'paused']) {
      mode = m;
      keyTarget.dispatchEvent(keyEvent('Space'));
    }
    expect(handlers.onFlip).toHaveBeenCalledTimes(3);
    expect(handlers.onRestart).not.toHaveBeenCalled();

    mode = 'gameover';
    keyTarget.dispatchEvent(keyEvent('Space'));
    expect(handlers.onRestart).toHaveBeenCalledTimes(1);
    expect(handlers.onFlip).toHaveBeenCalledTimes(3);

    keyTarget.dispatchEvent(keyEvent('KeyP'));
    keyTarget.dispatchEvent(keyEvent('KeyM'));
    expect(handlers.onPower).toHaveBeenCalledTimes(1);
    expect(handlers.onMute).toHaveBeenCalledTimes(1);
  });

  it('a held key repeats keydown and acts only once', () => {
    mode = 'playing';
    const e = keyEvent('Escape');
    e.repeat = true;
    keyTarget.dispatchEvent(e);
    expect(handlers.onPause).not.toHaveBeenCalled();
  });
});

describe('input: pointer flip (R1.1)', () => {
  it('a pointerdown on the canvas calls onFlip once', () => {
    const pointerTarget = new EventTarget();
    const onFlip = vi.fn();
    const dispose = attachInput({ keyTarget: new EventTarget(), pointerTarget }, { onFlip });

    pointerTarget.dispatchEvent(new Event('pointerdown'));
    expect(onFlip).toHaveBeenCalledTimes(1);
    dispose();
  });
});

describe('input: visibility pause (R6.4)', () => {
  it('calls onPause when the document becomes hidden', () => {
    const doc = new EventTarget();
    doc.hidden = false;
    const onPause = vi.fn();
    const dispose = attachInput({ keyTarget: new EventTarget(), doc }, { onPause });

    doc.dispatchEvent(new Event('visibilitychange'));
    expect(onPause).not.toHaveBeenCalled();

    doc.hidden = true;
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(onPause).toHaveBeenCalledTimes(1);
    dispose();
  });

  it('removes its listeners on dispose', () => {
    const doc = new EventTarget();
    const onPause = vi.fn();
    const dispose = attachInput({ keyTarget: new EventTarget(), doc }, { onPause });
    dispose();
    doc.hidden = true;
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(onPause).not.toHaveBeenCalled();
  });
});
