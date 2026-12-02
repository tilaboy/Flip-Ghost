// @vitest-environment jsdom
// Smoke tests for the browser wiring in public/src/main.js. The page markup comes from
// public/index.html. Canvas drawing is replaced by a no-op context, and frames are
// driven by hand instead of by requestAnimationFrame.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mount, parseSeed } from '../public/src/main.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.join(HERE, '..', 'public', 'index.html'), 'utf8');

// A context that accepts any drawing call, property write or chained access.
function chainable() {
  return new Proxy(function noop() {}, {
    get(_t, prop) {
      if (prop === Symbol.toPrimitive) return () => 0;
      return chainable();
    },
    set() {
      return true;
    },
    apply() {
      return chainable();
    },
  });
}

let mounted;

beforeEach(() => {
  HTMLCanvasElement.prototype.getContext = () => chainable();
});

afterEach(() => {
  if (mounted) mounted.dispose();
  mounted = null;
});

// Parses the page, then mounts the game with frames collected in a queue.
function harness({ search = '' } = {}) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const frames = [];
  const fetch = vi.fn(async () => ({ ok: true, status: 201 }));
  const game = mount(doc, window, {
    search,
    requestFrame: (cb) => frames.push(cb),
    fetch,
  });
  mounted = game;
  // Runs the next queued frame. Each call is one display frame of `ms` milliseconds.
  let now = 0;
  const pump = (ms = 1000 / 60) => {
    const cb = frames.shift();
    expect(cb, 'a frame must be queued').toBeTypeOf('function');
    now += ms;
    cb(now);
  };
  return { doc, game, frames, fetch, pump };
}

describe('page loads (R9.2)', () => {
  it('has the canvas, the power button and the aria-live status line', () => {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    expect(doc.getElementById('game').tagName).toBe('CANVAS');
    expect(doc.getElementById('power-button').tagName).toBe('BUTTON');
    const status = doc.getElementById('status');
    expect(status.getAttribute('aria-live')).toBe('polite');
  });

  it('mounts in ready mode with the power button disabled until the run starts', () => {
    const { game, doc } = harness();
    expect(game.state.mode).toBe('ready');
    expect(doc.getElementById('power-button').disabled).toBe(true);
  });
});

describe('loop starts (R4.2)', () => {
  it('queues a frame on start and keeps the loop running', () => {
    const { game, frames, pump } = harness();
    game.start();
    expect(frames).toHaveLength(1);
    pump();
    expect(frames).toHaveLength(1);
  });

  it('advances the simulation only after the first flip', () => {
    const { game, pump } = harness();
    game.start();
    pump();
    pump();
    expect(game.state.time).toBe(0);
    game.flipOrStart();
    expect(game.state.mode).toBe('playing');
    pump();
    pump();
    expect(game.state.time).toBeGreaterThan(0);
  });
});

describe('score changes (R4.2, R5.2)', () => {
  it('raises the score when the ghost passes obstacles during phase mode', () => {
    const { game, pump } = harness({ search: '?seed=7' });
    game.start();
    game.flipOrStart();
    expect(game.activatePower()).toBe(true);
    // Phase mode lasts 10 s, so the ghost keeps flying and passes obstacles in that time.
    for (let i = 0; i < 900 && game.state.score === 0 && game.state.mode === 'playing'; i++) {
      pump();
    }
    expect(game.state.score).toBeGreaterThan(0);
  });
});

describe('game over posts the score (R5.5, R5.6)', () => {
  it('posts the final score once to /api/scores', () => {
    const { game, fetch, pump } = harness();
    game.start();
    game.flipOrStart();
    for (let i = 0; i < 1200 && game.state.mode !== 'gameover'; i++) pump();
    expect(game.state.mode).toBe('gameover');

    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('/api/scores');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ name: 'Ghost', score: game.state.score });

    // More frames after game over do not post again.
    pump();
    pump();
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe('seed query parameter (R4.3)', () => {
  it('reads an integer seed and falls back to 1', () => {
    expect(parseSeed('?seed=42')).toBe(42);
    expect(parseSeed('?seed=-3')).toBe(-3);
    expect(parseSeed('')).toBe(1);
    expect(parseSeed('?seed=abc')).toBe(1);
    expect(parseSeed('?seed=1.5')).toBe(1);
  });

  it('seeds the engine from the page query', () => {
    const { game } = harness({ search: '?seed=42' });
    expect(game.state.seed).toBe(42);
  });
});
