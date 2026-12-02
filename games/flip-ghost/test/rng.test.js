// Tests for the seeded RNG. Uses node:test so it runs with `node --test`
// before vitest is wired in by the scaffold task.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../public/src/rng.js';
import * as config from '../public/src/config.js';

function take(rng, n) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(rng());
  return out;
}

test('same seed gives the same sequence', () => {
  assert.deepEqual(take(createRng(42), 1000), take(createRng(42), 1000));
});

test('different seeds give different sequences', () => {
  assert.notDeepEqual(take(createRng(1), 20), take(createRng(2), 20));
});

test('values stay in [0, 1)', () => {
  for (const v of take(createRng(7), 10000)) {
    assert.ok(v >= 0 && v < 1, `out of range: ${v}`);
  }
});

test('config exposes the constants from design.md', () => {
  assert.equal(config.STEP, 1 / 60);
  assert.equal(config.PHASE_DURATION, 10);
  assert.equal(config.COOLDOWN_DURATION, 20);
  assert.equal(config.PHASE_GRACE, 0.5);
  assert.equal(config.GAP_MIN, 150);
  assert.equal(config.GAP_MAX, 190);
  assert.equal(config.FLOOR_H, 60);
});
