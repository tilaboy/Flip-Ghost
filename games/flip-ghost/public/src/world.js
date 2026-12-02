// Obstacle course: spawn, move and remove graveyard obstacle pairs.
//
// One obstacle is one pair: a top piece hanging from the ceiling and a bottom
// piece standing on the floor band, with a vertical gap between them.
// The module has no DOM access and reads no wall-clock time. Time only moves
// through updateWorld(), so a paused game that does not call it freezes the course.

import {
  WIDTH,
  HEIGHT,
  FLOOR_H,
  SPEED,
  SPAWN_EVERY,
  GAP_MIN,
  GAP_MAX,
} from './config.js';

/** Obstacle kinds. The kind only changes drawing and width. */
export const KINDS = Object.freeze(['tombstone', 'tree', 'bats', 'gate']);

/** Pixel width of each kind. */
const WIDTHS = Object.freeze({ tombstone: 56, tree: 64, bats: 72, gate: 60 });

/** Smallest distance, px, between the gap and the ceiling or the floor band. */
const EDGE_MARGIN = 40;

/**
 * @returns {{ obstacles: Array<object>, spawnTimer: number }}
 */
export function createWorld() {
  return { obstacles: [], spawnTimer: 0 };
}

/**
 * Pixel width of an obstacle kind.
 * @param {string} kind one of KINDS
 * @returns {number}
 */
export function obstacleWidth(kind) {
  if (!Object.hasOwn(WIDTHS, kind)) throw new RangeError(`unknown obstacle kind: ${kind}`);
  return WIDTHS[kind];
}

/**
 * Adds one obstacle pair at the right edge of the canvas. The kind, gap size and
 * gap position come from rng, so the same seed gives the same course.
 * @param {ReturnType<typeof createWorld>} world
 * @param {() => number} rng returns floats in [0, 1)
 * @returns {object} the new obstacle
 */
export function spawnObstacle(world, rng) {
  const kind = KINDS[Math.floor(rng() * KINDS.length)];
  const gapH = GAP_MIN + Math.floor(rng() * (GAP_MAX - GAP_MIN + 1));
  const top = EDGE_MARGIN;
  const bottom = HEIGHT - FLOOR_H - EDGE_MARGIN;
  const gapY = top + Math.floor(rng() * (bottom - top - gapH + 1));
  const obstacle = {
    x: WIDTH,
    w: obstacleWidth(kind),
    gapY,
    gapH,
    kind,
    scored: false,
  };
  world.obstacles.push(obstacle);
  return obstacle;
}

/**
 * Advances the course by dt seconds: moves every obstacle left, removes the ones
 * that have left the screen, and spawns a new pair each SPAWN_EVERY seconds.
 * @param {ReturnType<typeof createWorld>} world
 * @param {number} dt seconds of simulated time, normally STEP
 * @param {() => number} rng
 */
export function updateWorld(world, dt, rng) {
  if (!(dt > 0)) return;

  for (const o of world.obstacles) {
    o.x -= SPEED * dt;
  }
  world.obstacles = world.obstacles.filter((o) => o.x + o.w >= 0);

  world.spawnTimer += dt;
  while (world.spawnTimer >= SPAWN_EVERY) {
    world.spawnTimer -= SPAWN_EVERY;
    spawnObstacle(world, rng);
  }
}

/**
 * The two solid rects of one obstacle pair, in logical pixels.
 * The top rect runs from the ceiling to the gap. The bottom rect runs from the
 * bottom of the gap to the floor band. Both rects have the same x and w.
 * @param {{ x: number, w: number, gapY: number, gapH: number }} obstacle
 * @returns {Array<{ x: number, y: number, w: number, h: number }>}
 */
export function hitboxRects(obstacle) {
  const { x, w, gapY, gapH } = obstacle;
  const floorY = HEIGHT - FLOOR_H;
  return [
    { x, y: 0, w, h: gapY },
    { x, y: gapY + gapH, w, h: floorY - (gapY + gapH) },
  ];
}
