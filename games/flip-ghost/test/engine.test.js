// Tests for the game engine: modes, flip, gravity, bounds, collision, score, phase, restart.
import { describe, it, expect } from 'vitest';
import {
  createEngine,
  flip,
  usePower,
  pause,
  resume,
  restart,
  step,
} from '../public/src/engine.js';
import {
  STEP,
  HEIGHT,
  FLOOR_H,
  GRAVITY,
  FLIP_IMPULSE,
  MAX_FALL,
  GHOST_X,
  GHOST_SIZE,
  HITBOX_INSET,
} from '../public/src/config.js';

const GROUND_Y = HEIGHT - FLOOR_H;
const START_Y = (GROUND_Y - GHOST_SIZE) / 2;

// An obstacle that spans the whole height except a gap at [gapY, gapY+gapH).
function obstacle(overrides) {
  return { x: 300, w: 56, gapY: 0, gapH: 500, kind: 'tombstone', scored: false, ...overrides };
}

// Obstacle placed right on the ghost, with a gap that is above the ghost.
function blockingObstacle() {
  return obstacle({ x: GHOST_X - 10, gapY: 0, gapH: 100 });
}

describe('engine: start state (R1.4, R6)', () => {
  it('starts in ready with the ghost centred, no score, power ready', () => {
    const s = createEngine({ seed: 7 });
    expect(s.mode).toBe('ready');
    expect(s.ghost.y).toBeCloseTo(START_Y, 6);
    expect(s.ghost.vy).toBe(0);
    expect(s.score).toBe(0);
    expect(s.power.state).toBe('ready');
    expect(s.deathReason).toBeNull();
  });

  it('holds the ghost still in ready', () => {
    const s = createEngine({ seed: 7 });
    for (let i = 0; i < 120; i++) step(s);
    expect(s.mode).toBe('ready');
    expect(s.ghost.y).toBeCloseTo(START_Y, 6);
    expect(s.time).toBe(0);
    expect(s.world.obstacles).toEqual([]);
  });
});

describe('engine: flip (R1.1, R1.4)', () => {
  it('starts playing on the first flip and sets the flip impulse', () => {
    const s = createEngine();
    expect(flip(s)).toBe(true);
    expect(s.mode).toBe('playing');
    expect(s.ghost.vy).toBe(FLIP_IMPULSE);
  });

  it('sets the impulse again on every flip while playing', () => {
    const s = createEngine();
    flip(s);
    step(s);
    expect(s.ghost.vy).not.toBe(FLIP_IMPULSE);
    flip(s);
    expect(s.ghost.vy).toBe(FLIP_IMPULSE);
  });

  it('is ignored while paused', () => {
    const s = createEngine();
    flip(s);
    pause(s);
    const vy = s.ghost.vy;
    expect(flip(s)).toBe(false);
    expect(s.ghost.vy).toBe(vy);
    expect(s.mode).toBe('paused');
  });
});

describe('engine: gravity and fixed steps (R1.2, R1.3)', () => {
  it('adds GRAVITY*STEP to vy and moves by vy*STEP each step', () => {
    const s = createEngine();
    flip(s);
    s.ghost.vy = 0;
    const y0 = s.ghost.y;
    step(s);
    expect(s.ghost.vy).toBeCloseTo(GRAVITY * STEP, 9);
    expect(s.ghost.y).toBeCloseTo(y0 + GRAVITY * STEP * STEP, 9);
    expect(s.time).toBeCloseTo(STEP, 12);
  });

  it('caps the fall speed at MAX_FALL', () => {
    const s = createEngine();
    flip(s);
    usePower(s); // keeps the ghost alive while it falls and clamps at the floor
    let peak = 0;
    for (let i = 0; i < 300; i++) {
      step(s);
      peak = Math.max(peak, s.ghost.vy);
    }
    expect(peak).toBeLessThanOrEqual(MAX_FALL + 1e-9);
    expect(peak).toBeGreaterThan(0);
  });
});

describe('engine: bounds (R3.2, R3.3)', () => {
  it('dies at the floor with reason bounds', () => {
    const s = createEngine();
    flip(s);
    s.ghost.vy = 0;
    for (let i = 0; i < 600 && s.mode === 'playing'; i++) step(s);
    expect(s.mode).toBe('gameover');
    expect(s.deathReason).toBe('bounds');
  });

  it('dies at the ceiling with reason bounds', () => {
    const s = createEngine();
    flip(s);
    for (let i = 0; i < 600 && s.mode === 'playing'; i++) {
      flip(s); // flapping every step pushes the ghost up
      step(s);
    }
    expect(s.mode).toBe('gameover');
    expect(s.deathReason).toBe('bounds');
  });

  it('does not die at the floor while phasing, and clamps the ghost inside', () => {
    const s = createEngine();
    flip(s);
    usePower(s);
    for (let i = 0; i < 590; i++) step(s);
    expect(s.mode).toBe('playing');
    const hitboxBottom = s.ghost.y + GHOST_SIZE - HITBOX_INSET;
    expect(hitboxBottom).toBeLessThanOrEqual(GROUND_Y + 1e-9);
  });
});

describe('engine: obstacle collision (R3.1, R3.4)', () => {
  it('dies with reason obstacle when the ghost hits an obstacle', () => {
    const s = createEngine();
    flip(s);
    s.world.obstacles.push(blockingObstacle());
    // The ghost falls into the lower solid part of the obstacle.
    for (let i = 0; i < 120 && s.mode === 'playing'; i++) step(s);
    expect(s.mode).toBe('gameover');
    expect(s.deathReason).toBe('obstacle');
  });

  it('does not treat a touch at the hitbox edge as a hit', () => {
    const s = createEngine();
    flip(s);
    // Gap starts at y=0, so the lower solid rect covers the ghost's rows. Its right edge
    // sits 1 px left of the hitbox's left edge after the step moves it by SPEED*STEP.
    const hitboxLeft = GHOST_X + HITBOX_INSET;
    s.world.obstacles.push(obstacle({ x: hitboxLeft - 56 + 1, gapY: 0, gapH: 100 }));
    s.ghost.vy = 0;
    s.ghost.y = START_Y;
    step(s);
    expect(s.mode).toBe('playing');
  });
});

describe('engine: scoring (R4.1)', () => {
  it('adds 1 once when the ghost centre passes the trailing edge', () => {
    const s = createEngine();
    flip(s);
    // Trailing edge at x+w = 100, left of the ghost centre (GHOST_X + GHOST_SIZE/2 = 140).
    s.world.obstacles.push(obstacle({ x: 44, w: 56, gapY: 0, gapH: 500 }));
    s.ghost.vy = 0;
    s.ghost.y = START_Y;
    step(s);
    expect(s.score).toBe(1);
    expect(s.world.obstacles[0].scored).toBe(true);
    step(s);
    expect(s.score).toBe(1);
  });

  it('does not score before the centre passes the trailing edge', () => {
    const s = createEngine();
    flip(s);
    // Trailing edge at x+w = 156 is still right of the ghost centre at 140.
    s.world.obstacles.push(obstacle({ x: 100, w: 56, gapY: 0, gapH: 500 }));
    s.ghost.vy = 0;
    s.ghost.y = START_Y;
    step(s);
    expect(s.score).toBe(0);
  });

  it('still scores while phasing', () => {
    const s = createEngine();
    flip(s);
    usePower(s);
    s.world.obstacles.push(obstacle({ x: 44, w: 56, gapY: 0, gapH: 100 }));
    s.ghost.y = START_Y;
    step(s);
    expect(s.score).toBe(1);
  });
});

describe('engine: superpower (R5.1, R5.7)', () => {
  it('starts phase mode from playing', () => {
    const s = createEngine();
    flip(s);
    expect(usePower(s)).toBe(true);
    expect(s.power.state).toBe('active');
  });

  it('is refused outside playing and leaves the power ready', () => {
    const s = createEngine();
    expect(usePower(s)).toBe(false); // ready
    expect(s.power.state).toBe('ready');
    flip(s);
    pause(s);
    expect(usePower(s)).toBe(false); // paused
    expect(s.power.state).toBe('ready');
  });

  it('phase mode lets the ghost pass an obstacle it is inside', () => {
    const s = createEngine();
    flip(s);
    usePower(s);
    s.world.obstacles.push(blockingObstacle());
    for (let i = 0; i < 60; i++) step(s);
    expect(s.mode).toBe('playing');
  });

  it('phase mode lasts 10 s of simulated time', () => {
    const s = createEngine();
    flip(s);
    usePower(s);
    for (let i = 0; i < 594; i++) step(s);
    expect(s.power.state).toBe('active');
    for (let i = 0; i < 12; i++) step(s);
    expect(s.power.state).toBe('cooldown');
  });

  it('freezes the power timers while paused', () => {
    const s = createEngine();
    flip(s);
    usePower(s);
    for (let i = 0; i < 60; i++) step(s);
    const before = { ...s.power };
    pause(s);
    for (let i = 0; i < 600; i++) step(s);
    expect(s.power).toEqual(before);
    resume(s);
    step(s);
    expect(s.power.remaining).toBeLessThan(before.remaining);
  });
});

describe('engine: phase end and collision (R5.3, R5.9)', () => {
  // Steps until phase mode ends. `beforeStep` runs first on each step. The ghost is held
  // at mid-height so the phase-end step itself does not hit the bounds.
  function runToPhaseEnd(s, beforeStep = () => {}) {
    for (let i = 0; i < 700 && s.power.state === 'active'; i++) {
      s.ghost.y = START_Y;
      s.ghost.vy = 0;
      beforeStep();
      step(s);
    }
    expect(s.power.state).toBe('cooldown');
  }

  it('applies collision on the step after phase ends when the ghost did not overlap', () => {
    const s = createEngine();
    flip(s);
    usePower(s);
    runToPhaseEnd(s);
    expect(s.mode).toBe('playing');
    // Grace is skipped: the obstacle lands on the ghost after phase ended without overlap.
    s.world.obstacles.push(blockingObstacle());
    s.ghost.y = START_Y;
    s.ghost.vy = 0;
    step(s);
    expect(s.mode).toBe('gameover');
    expect(s.deathReason).toBe('obstacle');
  });

  it('keeps collisions off during the grace when the ghost overlapped at phase end', () => {
    const s = createEngine();
    flip(s);
    usePower(s);
    // Keep an obstacle on the ghost for every phase step, so it overlaps at phase end.
    runToPhaseEnd(s, () => {
      s.world.obstacles = [blockingObstacle()];
    });
    expect(s.power.graceLeft).toBeGreaterThan(0);
    // The ghost is still inside the obstacle, so the grace runs and nothing ends the run.
    for (let i = 0; i < 5 && s.power.graceLeft > 0; i++) {
      s.ghost.y = START_Y;
      s.ghost.vy = 0;
      step(s);
    }
    expect(s.mode).toBe('playing');
  });
});

describe('engine: pause and resume (R6.1, R6.2)', () => {
  it('pauses only from playing and resumes only from paused', () => {
    const s = createEngine();
    expect(pause(s)).toBe(false); // ready
    flip(s);
    expect(pause(s)).toBe(true);
    expect(s.mode).toBe('paused');
    expect(resume(s)).toBe(true);
    expect(s.mode).toBe('playing');
    expect(resume(s)).toBe(false);
  });

  it('does not move the world or the ghost while paused', () => {
    const s = createEngine();
    flip(s);
    for (let i = 0; i < 90; i++) step(s);
    pause(s);
    const snapshot = JSON.stringify({ ghost: s.ghost, world: s.world, time: s.time });
    for (let i = 0; i < 300; i++) step(s);
    expect(JSON.stringify({ ghost: s.ghost, world: s.world, time: s.time })).toBe(snapshot);
  });
});

describe('engine: game over and restart (R3.5, R6.3, R5.8)', () => {
  it('does nothing after game over', () => {
    const s = createEngine();
    flip(s);
    s.ghost.vy = 0;
    for (let i = 0; i < 600 && s.mode === 'playing'; i++) step(s);
    expect(s.mode).toBe('gameover');
    const snapshot = JSON.stringify({ ghost: s.ghost, time: s.time });
    step(s);
    expect(JSON.stringify({ ghost: s.ghost, time: s.time })).toBe(snapshot);
  });

  it('restart resets mode, score, power, course and death reason', () => {
    const s = createEngine({ seed: 3 });
    flip(s);
    usePower(s);
    s.world.obstacles.push(obstacle({ x: 44, w: 56, gapY: 0, gapH: 500 }));
    step(s);
    expect(s.score).toBe(1);
    s.mode = 'gameover';
    s.deathReason = 'obstacle';
    restart(s);
    expect(s.mode).toBe('ready');
    expect(s.score).toBe(0);
    expect(s.power.state).toBe('ready');
    expect(s.world.obstacles).toEqual([]);
    expect(s.deathReason).toBeNull();
    expect(s.ghost.y).toBeCloseTo(START_Y, 6);
    expect(s.time).toBe(0);
  });
});

describe('engine: determinism (R2.5, correctness property 6)', () => {
  function play(seed) {
    const s = createEngine({ seed });
    flip(s);
    for (let i = 0; i < 900 && s.mode === 'playing'; i++) {
      if (i % 25 === 0) flip(s);
      if (i === 300) usePower(s);
      step(s);
    }
    return s;
  }

  it('the same seed and inputs give the same state', () => {
    const a = play(42);
    const b = play(42);
    expect(a.mode).toBe(b.mode);
    expect(a.score).toBe(b.score);
    expect(a.ghost).toEqual(b.ghost);
    expect(a.world).toEqual(b.world);
    expect(a.deathReason).toBe(b.deathReason);
  });
});
