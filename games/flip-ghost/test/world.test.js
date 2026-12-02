// Tests for the obstacle course: spawn, move, remove, gap bounds, kinds, hitboxes.
import { describe, it, expect } from 'vitest';
import {
  createWorld,
  spawnObstacle,
  updateWorld,
  hitboxRects,
  obstacleWidth,
  KINDS,
} from '../public/src/world.js';
import { createRng } from '../public/src/rng.js';
import {
  WIDTH,
  HEIGHT,
  FLOOR_H,
  SPEED,
  SPAWN_EVERY,
  GAP_MIN,
  GAP_MAX,
  STEP,
} from '../public/src/config.js';

// Advances the course by whole simulation steps, the way engine.step() does.
function run(world, steps, rng) {
  for (let i = 0; i < steps; i++) updateWorld(world, STEP, rng);
}

describe('world: start state', () => {
  it('starts with no obstacles and a zero spawn timer', () => {
    expect(createWorld()).toEqual({ obstacles: [], spawnTimer: 0 });
  });
});

describe('world: spawn (R2.2)', () => {
  it('adds a pair at the right edge of the canvas', () => {
    const world = createWorld();
    const o = spawnObstacle(world, createRng(1));
    expect(world.obstacles).toEqual([o]);
    expect(o.x).toBe(WIDTH);
    expect(o.scored).toBe(false);
  });

  it('spawns one pair every SPAWN_EVERY seconds', () => {
    const world = createWorld();
    const rng = createRng(3);
    // Just under one interval: nothing yet.
    run(world, Math.floor((SPAWN_EVERY - STEP / 2) / STEP), rng);
    expect(world.obstacles.length).toBe(0);
    // Past one interval: exactly one pair.
    run(world, 2, rng);
    expect(world.obstacles.length).toBe(1);
  });

  it('keeps the spawn timer remainder across intervals', () => {
    const world = createWorld();
    updateWorld(world, SPAWN_EVERY + 0.3, createRng(5));
    expect(world.obstacles.length).toBe(1);
    expect(world.spawnTimer).toBeCloseTo(0.3, 9);
  });

  it('does nothing when dt is zero or negative', () => {
    const world = createWorld();
    updateWorld(world, 0, createRng(1));
    updateWorld(world, -1, createRng(1));
    expect(world).toEqual({ obstacles: [], spawnTimer: 0 });
  });
});

describe('world: move (R2.1)', () => {
  it('moves obstacles left at SPEED px/s', () => {
    const world = createWorld();
    const o = spawnObstacle(world, createRng(2));
    const start = o.x;
    updateWorld(world, 0.5, createRng(2));
    expect(o.x).toBeCloseTo(start - SPEED * 0.5, 9);
  });

  it('keeps the same object across updates', () => {
    const world = createWorld();
    const o = spawnObstacle(world, createRng(2));
    updateWorld(world, STEP, createRng(2));
    expect(world.obstacles[0]).toBe(o);
  });
});

describe('world: remove (R2.3)', () => {
  it('removes an obstacle once its right edge leaves the left edge', () => {
    const world = createWorld();
    const rng = createRng(4);
    const o = spawnObstacle(world, rng);
    // Time to travel from x = WIDTH to x + w = 0.
    const seconds = (WIDTH + o.w) / SPEED;
    run(world, Math.ceil(seconds / STEP) + 1, rng);
    expect(world.obstacles).not.toContain(o);
  });

  it('keeps an obstacle whose right edge is still on screen', () => {
    const world = createWorld();
    const rng = createRng(4);
    const o = spawnObstacle(world, rng);
    o.x = -o.w + 10; // right edge at x = 10; one step moves it about 2 px
    updateWorld(world, STEP, rng);
    expect(world.obstacles).toContain(o);
  });

  it('never leaves an obstacle fully off screen in the list', () => {
    const world = createWorld();
    const rng = createRng(12);
    for (let i = 0; i < 3000; i++) {
      updateWorld(world, STEP, rng);
      for (const o of world.obstacles) {
        expect(o.x + o.w).toBeGreaterThanOrEqual(0);
      }
    }
  });
});

describe('world: gap bounds (R2.4)', () => {
  it('gives every gap a height from GAP_MIN to GAP_MAX', () => {
    const world = createWorld();
    const rng = createRng(21);
    for (let i = 0; i < 500; i++) {
      const o = spawnObstacle(world, rng);
      expect(o.gapH).toBeGreaterThanOrEqual(GAP_MIN);
      expect(o.gapH).toBeLessThanOrEqual(GAP_MAX);
      expect(Number.isInteger(o.gapH)).toBe(true);
    }
  });

  it('keeps every gap inside the playable height with a 40 px margin', () => {
    const world = createWorld();
    const rng = createRng(22);
    const floorY = HEIGHT - FLOOR_H;
    for (let i = 0; i < 2000; i++) {
      const o = spawnObstacle(world, rng);
      expect(o.gapY).toBeGreaterThanOrEqual(40);
      expect(o.gapY + o.gapH).toBeLessThanOrEqual(floorY - 40);
    }
  });

  it('hits both extremes of the gap position over many spawns', () => {
    const world = createWorld();
    const rng = createRng(23);
    let minY = Infinity;
    let maxBottom = -Infinity;
    for (let i = 0; i < 2000; i++) {
      const o = spawnObstacle(world, rng);
      minY = Math.min(minY, o.gapY);
      maxBottom = Math.max(maxBottom, o.gapY + o.gapH);
    }
    expect(minY).toBe(40);
    expect(maxBottom).toBe(HEIGHT - FLOOR_H - 40);
  });
});

describe('world: obstacle kinds (R2.2)', () => {
  it('uses only the four kinds', () => {
    expect(KINDS).toEqual(['tombstone', 'tree', 'bats', 'gate']);
  });

  it('draws every kind across many spawns', () => {
    const world = createWorld();
    const rng = createRng(31);
    const seen = new Set();
    for (let i = 0; i < 400; i++) seen.add(spawnObstacle(world, rng).kind);
    expect([...seen].sort()).toEqual([...KINDS].sort());
  });

  it('gives each kind its own width, matching obstacleWidth()', () => {
    const world = createWorld();
    const rng = createRng(32);
    for (let i = 0; i < 200; i++) {
      const o = spawnObstacle(world, rng);
      expect(o.w).toBe(obstacleWidth(o.kind));
      expect(o.w).toBeGreaterThan(0);
    }
  });

  it('rejects an unknown kind in obstacleWidth()', () => {
    expect(() => obstacleWidth('dragon')).toThrow(RangeError);
  });
});

describe('world: hitbox rects', () => {
  it('returns a top rect from the ceiling to the gap and a bottom rect to the floor band', () => {
    const o = { x: 200, w: 60, gapY: 100, gapH: 170 };
    const [top, bottom] = hitboxRects(o);
    expect(top).toEqual({ x: 200, y: 0, w: 60, h: 100 });
    expect(bottom).toEqual({ x: 200, y: 270, w: 60, h: HEIGHT - FLOOR_H - 270 });
  });

  it('leaves exactly gapH px between the two rects', () => {
    const o = { x: 0, w: 56, gapY: 80, gapH: 160 };
    const [top, bottom] = hitboxRects(o);
    expect(bottom.y - (top.y + top.h)).toBe(160);
  });

  it('follows the obstacle when it moves', () => {
    const world = createWorld();
    const rng = createRng(41);
    const o = spawnObstacle(world, rng);
    updateWorld(world, 0.1, rng);
    const [top] = hitboxRects(o);
    expect(top.x).toBeCloseTo(o.x, 9);
  });

  it('keeps every rect inside the world bounds (no rect below the floor band)', () => {
    const world = createWorld();
    const rng = createRng(42);
    for (let i = 0; i < 500; i++) {
      const o = spawnObstacle(world, rng);
      for (const r of hitboxRects(o)) {
        expect(r.h).toBeGreaterThanOrEqual(0);
        expect(r.y + r.h).toBeLessThanOrEqual(HEIGHT - FLOOR_H);
        expect(r.w).toBe(o.w);
      }
    }
  });
});

describe('world: seeded determinism (R2.5)', () => {
  it('the same seed gives the same obstacle sequence', () => {
    const a = createWorld();
    const b = createWorld();
    const ra = createRng(77);
    const rb = createRng(77);
    run(a, 1200, ra);
    run(b, 1200, rb);
    expect(a).toEqual(b);
    expect(a.obstacles.length).toBeGreaterThan(0);
  });

  it('different seeds give different courses', () => {
    const a = createWorld();
    const b = createWorld();
    run(a, 1200, createRng(1));
    run(b, 1200, createRng(2));
    expect(a.obstacles).not.toEqual(b.obstacles);
  });
});
