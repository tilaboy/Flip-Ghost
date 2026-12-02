// Tests for the seeded RNG and the config constants used by the simulation.
import { describe, it, expect } from 'vitest';
import { createRng } from '../public/src/rng.js';
import * as config from '../public/src/config.js';

function take(rng, n) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(rng());
  return out;
}

describe('createRng', () => {
  it('same seed gives the same sequence', () => {
    expect(take(createRng(42), 1000)).toEqual(take(createRng(42), 1000));
  });

  it('different seeds give different sequences', () => {
    expect(take(createRng(1), 20)).not.toEqual(take(createRng(2), 20));
  });

  it('values stay in [0, 1)', () => {
    for (const v of take(createRng(7), 10000)) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe('config', () => {
  it('exposes the constants from design.md', () => {
    expect(config.STEP).toBe(1 / 60);
    expect(config.PHASE_DURATION).toBe(10);
    expect(config.COOLDOWN_DURATION).toBe(20);
    expect(config.PHASE_GRACE).toBe(0.5);
    expect(config.GAP_MIN).toBe(150);
    expect(config.GAP_MAX).toBe(190);
    expect(config.FLOOR_H).toBe(60);
  });
});
