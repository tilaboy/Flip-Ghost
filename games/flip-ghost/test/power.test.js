import { describe, it, expect } from 'vitest';
import { createPower, use, tick, isPhasing, reset } from '../public/src/power.js';

const STEP = 1 / 60;
const CONFIG = { PHASE_DURATION: 10, COOLDOWN_DURATION: 20, PHASE_GRACE: 0.5 };

// Advances by whole simulation steps, the way engine.step() does.
function run(power, steps) {
  for (let i = 0; i < steps; i++) tick(power, STEP);
}

describe('power: start state', () => {
  it('starts in ready with no timers and no phasing', () => {
    const p = createPower(CONFIG);
    expect(p).toEqual({ state: 'ready', remaining: 0, graceLeft: 0 });
    expect(isPhasing(p)).toBe(false);
  });
});

describe('power: use (R5.1)', () => {
  it('moves ready to active for 10 s and turns phasing on', () => {
    const p = createPower(CONFIG);
    expect(use(p)).toBe(true);
    expect(p.state).toBe('active');
    expect(p.remaining).toBe(10);
    expect(isPhasing(p)).toBe(true);
  });

  it('is refused while active, leaving the timer unchanged', () => {
    const p = createPower(CONFIG);
    use(p);
    run(p, 60);
    const before = { ...p };
    expect(use(p)).toBe(false);
    expect(p).toEqual(before);
  });

  it('is refused during the cooldown and during the grace', () => {
    const p = createPower(CONFIG);
    use(p);
    run(p, 600); // phase ends, grace starts
    expect(p.state).toBe('cooldown');
    expect(use(p)).toBe(false);
    expect(p.state).toBe('cooldown');
    run(p, 1200 + 600); // well into the cooldown, back to ready
    expect(p.state).toBe('ready');
  });
});

describe('power: active lasts 10 s (R5.3)', () => {
  it('is still active at 9.9 s and has ended by 10.1 s', () => {
    const p = createPower(CONFIG);
    use(p);
    run(p, 594); // 9.9 s
    expect(p.state).toBe('active');
    run(p, 6); // 10.0 s
    run(p, 6); // 10.2 s
    expect(p.state).toBe('cooldown');
  });

  it('ends phase mode within one step of 10 s', () => {
    const p = createPower(CONFIG);
    use(p);
    run(p, 599);
    expect(p.state).toBe('active');
    run(p, 2);
    expect(p.state).not.toBe('active');
  });
});

describe('power: grace of 0.5 s (R5.9)', () => {
  it('keeps isPhasing true for 0.5 s after phase mode ends', () => {
    const p = createPower(CONFIG);
    use(p);
    run(p, 600 + 15); // 0.25 s into the cooldown
    expect(p.state).toBe('cooldown');
    expect(isPhasing(p)).toBe(true);
    expect(p.graceLeft).toBeCloseTo(0.25, 6);
  });

  it('stops phasing once the 0.5 s grace has run out', () => {
    const p = createPower(CONFIG);
    use(p);
    run(p, 600 + 40); // about 0.67 s into the cooldown
    expect(p.state).toBe('cooldown');
    expect(isPhasing(p)).toBe(false);
    expect(p.graceLeft).toBe(0);
  });
});

describe('power: cooldown lasts 20 s (R5.4, R5.6)', () => {
  it('is in cooldown for 20 s after phase mode ends, then ready', () => {
    const p = createPower(CONFIG);
    use(p);
    run(p, 600); // phase ends
    run(p, 1190); // 19.83 s into the cooldown
    expect(p.state).toBe('cooldown');
    expect(p.remaining).toBeGreaterThan(0);
    run(p, 20); // 20.17 s into the cooldown
    expect(p.state).toBe('ready');
    expect(p.remaining).toBe(0);
  });

  it('returns to ready on a single step that crosses the end of cooldown', () => {
    const p = createPower(CONFIG);
    use(p);
    tick(p, 30 - STEP); // phase (10 s) plus cooldown almost done
    expect(p.state).toBe('cooldown');
    tick(p, 2 * STEP);
    expect(p.state).toBe('ready');
  });

  it('carries leftover time across the phase-to-cooldown transition', () => {
    const p = createPower(CONFIG);
    use(p);
    tick(p, 10.25); // 0.25 s past the end of phase mode
    expect(p.state).toBe('cooldown');
    expect(p.remaining).toBeCloseTo(19.75, 9);
    expect(p.graceLeft).toBeCloseTo(0.25, 9);
    expect(isPhasing(p)).toBe(true);
  });

  it('is not usable again until ready', () => {
    const p = createPower(CONFIG);
    use(p);
    run(p, 600 + 600);
    expect(p.state).toBe('cooldown');
    expect(use(p)).toBe(false);
  });
});

describe('power: reset (R5.8)', () => {
  it('returns to ready from active and from cooldown', () => {
    const p = createPower(CONFIG);
    use(p);
    run(p, 120);
    reset(p);
    expect(p).toEqual({ state: 'ready', remaining: 0, graceLeft: 0 });
    expect(isPhasing(p)).toBe(false);

    use(p);
    run(p, 700);
    reset(p);
    expect(p).toEqual({ state: 'ready', remaining: 0, graceLeft: 0 });
  });

  it('allows the power to be used again after a reset', () => {
    const p = createPower(CONFIG);
    use(p);
    run(p, 700);
    reset(p);
    expect(use(p)).toBe(true);
    expect(p.remaining).toBe(10);
  });
});

describe('power: timers freeze without ticks (R5.7)', () => {
  it('does not move when no tick is called', () => {
    const p = createPower(CONFIG);
    use(p);
    run(p, 300);
    const frozen = { ...p };
    // Paused game: engine.step() is not called, so tick() is not called either.
    expect(p).toEqual(frozen);
    expect(p.state).toBe('active');
  });

  it('ignores ticks in ready and does not start a timer', () => {
    const p = createPower(CONFIG);
    run(p, 6000);
    expect(p).toEqual({ state: 'ready', remaining: 0, graceLeft: 0 });
  });

  it('ignores a zero or negative dt', () => {
    const p = createPower(CONFIG);
    use(p);
    tick(p, 0);
    tick(p, -1);
    expect(p.state).toBe('active');
    expect(p.remaining).toBe(10);
  });
});

describe('power: configuration', () => {
  it('uses the durations from the config it was created with', () => {
    const p = createPower({ PHASE_DURATION: 2, COOLDOWN_DURATION: 4, PHASE_GRACE: 0.5 });
    use(p);
    expect(p.remaining).toBe(2);
    tick(p, 2);
    expect(p.state).toBe('cooldown');
    expect(p.remaining).toBe(4);
    expect(p.graceLeft).toBe(0.5);
  });
});
