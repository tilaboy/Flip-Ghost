// Game state machine, ghost physics, collision, score and restart.
//
// Modes: ready -> playing <-> paused, playing -> gameover, gameover -> ready (restart).
// The module has no DOM access and reads no wall-clock time. Time only moves through
// step(), so a paused or non-playing game that does not call step() freezes every timer.
//
// Depends on: config.js (constants), rng.js (createRng), power.js (superpower state),
// world.js (obstacle course).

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
  PHASE_DURATION,
  COOLDOWN_DURATION,
  PHASE_GRACE,
} from './config.js';
import { createRng } from './rng.js';
import { createPower, use, tick, isPhasing, reset as resetPower } from './power.js';
import { createWorld, updateWorld, hitboxRects } from './world.js';

const GROUND_Y = HEIGHT - FLOOR_H;
const START_Y = (GROUND_Y - GHOST_SIZE) / 2;

/**
 * Creates a fresh game in `ready` mode.
 * @param {{ seed?: number }} [options] seed for the obstacle course (default 1)
 * @returns {object} engine state
 */
export function createEngine({ seed = 1 } = {}) {
  const state = {
    seed,
    mode: 'ready',
    ghost: { y: START_Y, vy: 0 },
    world: createWorld(),
    power: createPower({ PHASE_DURATION, COOLDOWN_DURATION, PHASE_GRACE }),
    score: 0,
    time: 0,
    rng: createRng(seed),
    deathReason: null,
    // True when phase mode ended while the ghost overlapped an obstacle (R5.9).
    // Only then does the grace keep collisions off.
    graceOverlap: false,
  };
  return state;
}

/**
 * Sets the ghost's upward velocity. In `ready` it also starts `playing`.
 * Ignored in `paused` and `gameover`.
 * @returns {boolean} true when the flip was applied
 */
export function flip(state) {
  if (state.mode === 'ready') state.mode = 'playing';
  if (state.mode !== 'playing') return false;
  state.ghost.vy = FLIP_IMPULSE;
  return true;
}

/**
 * Starts the superpower (phase mode). Only in `playing`, and only when the power is ready.
 * @returns {boolean} true when phase mode started
 */
export function usePower(state) {
  if (state.mode !== 'playing') return false;
  return use(state.power);
}

/**
 * Freezes the game. Only from `playing`.
 * @returns {boolean} true when the game paused
 */
export function pause(state) {
  if (state.mode !== 'playing') return false;
  state.mode = 'paused';
  return true;
}

/**
 * Resumes a paused game. Only from `paused`.
 * @returns {boolean} true when the game resumed
 */
export function resume(state) {
  if (state.mode !== 'paused') return false;
  state.mode = 'playing';
  return true;
}

/**
 * Starts a new run with the same seed: new course, score 0, power ready, mode `ready`.
 * Best score is kept by the caller, not here.
 */
export function restart(state) {
  state.mode = 'ready';
  state.ghost = { y: START_Y, vy: 0 };
  state.world = createWorld();
  resetPower(state.power);
  state.score = 0;
  state.time = 0;
  state.rng = createRng(state.seed);
  state.deathReason = null;
  state.graceOverlap = false;
}

/**
 * Advances the game by one STEP. Does nothing unless the mode is `playing`.
 *
 * Order: power timers, gravity and move, obstacle course, score, bounds, collision.
 * Phase mode skips the bounds death and the collision check. The bounds are clamped
 * instead, so the ghost stays on screen. Movement, gravity and scoring keep running.
 */
export function step(state) {
  if (state.mode !== 'playing') return;

  const wasActive = state.power.state === 'active';
  tick(state.power, STEP);
  state.time += STEP;
  if (!isPhasing(state.power)) state.graceOverlap = false;

  moveGhost(state);
  updateWorld(state.world, STEP, state.rng);
  scoreObstacles(state);

  // R5.9: the grace starts only when phase mode ends with the ghost inside an obstacle.
  const phaseEnded = wasActive && state.power.state !== 'active';
  if (phaseEnded) state.graceOverlap = hitsObstacle(state);

  const phasing = state.power.state === 'active' || (state.graceOverlap && isPhasing(state.power));
  if (!phasing && outOfBounds(state.ghost)) {
    die(state, 'bounds');
    return;
  }
  if (phasing) clampToBounds(state.ghost);

  if (!phasing && hitsObstacle(state)) {
    die(state, 'obstacle');
  }
}

// --- internals -------------------------------------------------------------

function moveGhost(state) {
  const g = state.ghost;
  g.vy = Math.min(g.vy + GRAVITY * STEP, MAX_FALL);
  g.y += g.vy * STEP;
}

// Hitbox of the ghost: the sprite shrunk by HITBOX_INSET on every side (R3.4).
function ghostRect(ghost) {
  return {
    x: GHOST_X + HITBOX_INSET,
    y: ghost.y + HITBOX_INSET,
    w: GHOST_SIZE - 2 * HITBOX_INSET,
    h: GHOST_SIZE - 2 * HITBOX_INSET,
  };
}

function outOfBounds(ghost) {
  const r = ghostRect(ghost);
  return r.y < 0 || r.y + r.h > GROUND_Y;
}

// Moves the ghost back inside the ceiling and the floor band, and stops its fall.
function clampToBounds(ghost) {
  const inset = HITBOX_INSET;
  const minY = -inset;
  const maxY = GROUND_Y - GHOST_SIZE + inset;
  if (ghost.y < minY) {
    ghost.y = minY;
    ghost.vy = 0;
  } else if (ghost.y > maxY) {
    ghost.y = maxY;
    ghost.vy = 0;
  }
}

function hitsObstacle(state) {
  const g = ghostRect(state.ghost);
  for (const o of state.world.obstacles) {
    for (const r of hitboxRects(o)) {
      if (overlaps(g, r)) return true;
    }
  }
  return false;
}

// Strict overlap: rects that only touch at an edge do not count.
function overlaps(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

// R4.1: one point when the ghost's centre passes an obstacle's trailing edge.
function scoreObstacles(state) {
  const centreX = GHOST_X + GHOST_SIZE / 2;
  for (const o of state.world.obstacles) {
    if (!o.scored && o.x + o.w < centreX) {
      o.scored = true;
      state.score += 1;
    }
  }
}

function die(state, reason) {
  state.mode = 'gameover';
  state.deathReason = reason;
}
