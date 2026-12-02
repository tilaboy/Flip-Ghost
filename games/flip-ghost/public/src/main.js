// Browser wiring for Flip Ghost: canvas, fixed-step loop, keys and taps, the
// phase power button, the aria-live status line and the game-over score post.
// Game rules stay in engine.js. Drawing stays in render.js.
//
// mount() has no side effects until it is called, so the smoke test can mount
// the page in jsdom. index.html calls mount(document, window) once.

import { STEP } from './config.js';
import { createEngine, flip, usePower, pause, resume, restart, step } from './engine.js';
import { drawFrame, overlayLines } from './render.js';

const MAX_FRAME_SECONDS = 0.25; // a long pause (tab switch) never runs more than this of catch-up
const DEFAULT_SEED = 1;
const PLAYER_NAME = 'Ghost';    // name sent with the score; the server accepts 1 to 12 printable characters

/**
 * Reads the ?seed= query value. Returns DEFAULT_SEED when it is missing or not an integer.
 * @param {string} search query string, e.g. "?seed=42"
 * @returns {number}
 */
export function parseSeed(search) {
  const raw = new URLSearchParams(search).get('seed');
  if (raw === null || !/^-?\d{1,10}$/.test(raw.trim())) return DEFAULT_SEED;
  return Number(raw.trim());
}

/**
 * Wires the page to the game. Call once per page.
 * @param {Document} doc page with #game, #power-button, #restart-button and #status
 * @param {Window} win window for keys, location and animation frames
 * @param {object} [opts]
 * @param {string} [opts.search] query string; defaults to win.location.search
 * @param {(cb: Function) => unknown} [opts.requestFrame] animation frame scheduler
 * @param {(url: string, init: object) => Promise<{ok: boolean, status: number}>} [opts.fetch]
 * @returns {{ state: object, start: Function, advance: Function, draw: Function,
 *   flipOrStart: Function, activatePower: Function, resetRun: Function, dispose: Function }}
 */
export function mount(doc, win, opts = {}) {
  const canvas = doc.getElementById('game');
  const ctx = canvas.getContext('2d');
  const powerButton = doc.getElementById('power-button');
  const restartButton = doc.getElementById('restart-button');
  const statusLine = doc.getElementById('status');

  const search = opts.search ?? win.location?.search ?? '';
  const state = createEngine({ seed: parseSeed(search) });
  const requestFrame = opts.requestFrame ?? ((cb) => win.requestAnimationFrame(cb));
  const fetchFn = opts.fetch ?? ((url, init) => win.fetch(url, init));
  const reducedMotion = Boolean(win.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

  let clock = 0;          // animation seconds, from the frame times
  let acc = 0;           // simulated seconds not yet stepped
  let best = 0;          // best score this page session
  let runId = 0;         // bumps on every restart, so late score posts are ignored
  let posted = false;    // the game-over score post was sent for this run
  let gameoverAt = 0;    // clock value when the run ended
  let postNote = '';     // result of the score post, shown after the overlay text
  let lastStatus = null;
  let lastButton = null;
  let lastFrameTime = null;

  // --- simulation ----------------------------------------------------------

  function advance(seconds) {
    clock += Math.max(0, seconds);
    if (state.mode !== 'playing') {
      acc = 0;
    } else {
      acc = Math.min(acc + Math.max(0, seconds), MAX_FRAME_SECONDS);
      while (acc >= STEP && state.mode === 'playing') {
        step(state);
        acc -= STEP;
      }
    }
    if (state.mode === 'gameover' && !posted) onGameOver();
  }

  function onGameOver() {
    posted = true;
    gameoverAt = clock;
    best = Math.max(best, state.score);
    const run = runId;
    const score = state.score;
    postScore(score).then(
      () => {
        if (run === runId) postNote = `Score ${score} laid to rest on the board.`;
      },
      (err) => {
        if (run === runId) postNote = `Score ${score} not posted (${err.message}).`;
      },
    );
  }

  // Resolves when the server accepts the score. Rejects on a network or HTTP error.
  function postScore(score) {
    return new Promise((resolve) => resolve(fetchFn('/api/scores', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: PLAYER_NAME, score }),
    }))).then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
    });
  }

  // --- player actions --------------------------------------------------------

  function flipOrStart() {
    if (state.mode === 'gameover') return resetRun();
    return flip(state);
  }

  function activatePower() {
    return usePower(state);
  }

  function togglePause() {
    if (state.mode === 'playing') return pause(state);
    return resume(state);
  }

  function resetRun() {
    restart(state);
    acc = 0;
    posted = false;
    postNote = '';
    runId += 1;
    return true;
  }

  // --- drawing and status ----------------------------------------------------

  function draw() {
    drawFrame(ctx, state, {
      t: clock,
      reducedMotion,
      best: Math.max(best, state.score),
      deathReason: state.deathReason,
      gameoverAt,
    });
    updateControls();
  }

  function updateControls() {
    const p = state.power;
    const disabled = state.mode !== 'playing' || p.state !== 'ready';
    if (powerButton.disabled !== disabled) powerButton.disabled = disabled;
    if (powerButton.dataset.state !== p.state) powerButton.dataset.state = p.state;
    const label = powerButtonLabel(p);
    if (powerButton.textContent !== label) powerButton.textContent = label;

    const lines = overlayLines(state, { best: Math.max(best, state.score) });
    const base = lines ? lines[0].text : `Flying. Score ${state.score}. ${powerText(p)}`;
    const text = [base, postNote].filter(Boolean).join(' ');
    if (text !== lastStatus) {
      lastStatus = text;
      statusLine.textContent = text;
      statusLine.dataset.kind = state.mode === 'gameover' ? 'danger' : '';
    }
  }

  // --- loop ------------------------------------------------------------------

  function frame(timestamp) {
    const seconds = lastFrameTime === null ? 0 : (timestamp - lastFrameTime) / 1000;
    lastFrameTime = timestamp;
    advance(seconds);
    draw();
    requestFrame(frame);
  }

  // --- input -------------------------------------------------------------------

  function onKeyDown(e) {
    // Buttons handle their own Space and Enter. Keep those keys away from the game.
    if (e.target && e.target.tagName === 'BUTTON') return;
    switch (e.code) {
      case 'Space':
        e.preventDefault();
        flipOrStart();
        break;
      case 'Enter':
        if (state.mode === 'paused') resume(state);
        else if (state.mode === 'gameover') resetRun();
        break;
      case 'Escape':
      case 'KeyP':
        togglePause();
        break;
      case 'KeyE':
        activatePower();
        break;
      default:
        break;
    }
  }

  function onVisibilityChange() {
    if (doc.hidden) pause(state);
  }

  const onPointerDown = () => flipOrStart();
  const onPowerClick = () => activatePower();
  const onRestartClick = () => resetRun();

  win.addEventListener?.('keydown', onKeyDown);
  doc.addEventListener('visibilitychange', onVisibilityChange);
  canvas.addEventListener('pointerdown', onPointerDown);
  powerButton.addEventListener('click', onPowerClick);
  restartButton.addEventListener('click', onRestartClick);

  return {
    state,

    /** Starts the frame loop. Each frame advances the game and redraws it. */
    start() {
      draw();
      requestFrame(frame);
      return this;
    },

    /** Advances the game by `seconds` of wall time. Exposed for tests. */
    advance,

    /** Redraws the canvas and the controls without advancing time. */
    draw,

    flipOrStart,
    activatePower,
    resetRun,

    /** Removes every listener this mount added. */
    dispose() {
      win.removeEventListener?.('keydown', onKeyDown);
      doc.removeEventListener('visibilitychange', onVisibilityChange);
      canvas.removeEventListener('pointerdown', onPointerDown);
      powerButton.removeEventListener('click', onPowerClick);
      restartButton.removeEventListener('click', onRestartClick);
    },
  };
}

function powerButtonLabel(p) {
  if (p.state === 'active') return `Phasing: ${Math.ceil(p.remaining)} s`;
  if (p.state === 'cooldown') return `Recharging: ${Math.ceil(p.remaining)} s`;
  return 'Phase power: ready';
}

function powerText(p) {
  if (p.state === 'active') return `Phase: pass through objects, ${Math.ceil(p.remaining)} s left.`;
  if (p.state === 'cooldown') return `Recharging, ${Math.ceil(p.remaining)} s left.`;
  return 'Phase power ready. Press E.';
}
