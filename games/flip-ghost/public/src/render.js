// Canvas drawing for Flip Ghost: graveyard, obstacles, ghost, HUD and overlays.
//
// drawFrame() reads the engine state and draws it. It never changes the state.
// All shapes are canvas paths. No image or sound files are loaded.
//
// Colours follow the theme: black sky, ghost white ghost, pumpkin orange score,
// poison green ready power, blood red game over, candle yellow for the ask prompt.

import { WIDTH, HEIGHT, FLOOR_H, GHOST_X, GHOST_SIZE, PHASE_DURATION } from './config.js';

export const COLOURS = Object.freeze({
  sky: '#000000',
  moon: '#f5f1dc',
  fog: 'rgba(160, 170, 190, 0.10)',
  stone: '#2b2b35',
  stoneEdge: '#4a4a5a',
  grass: '#1c2a1c',
  wood: '#3a2e24',
  bat: '#1a1a22',
  ghost: '#f4f4fa',
  ghostEye: '#101018',
  phaseGlow: '#7ff7ff',
  score: '#ff7518',
  powerReady: '#39ff88',
  powerCooldown: '#6b6b78',
  powerActive: '#7ff7ff',
  text: '#f4f4fa',
  note: '#c8c2b4',
  danger: '#ff2a2a',
  ask: '#ffd23f',
});

const FONT = 'monospace';
const FLOOR_Y = HEIGHT - FLOOR_H;
const GRACE_BLINK_SWITCHES = 2; // alpha switches 2 times per second, under the 3 flashes/s limit (R8.4)
const SHAKE_TIME = 0.3;     // s, game-over shake length (R8.3)
const SHAKE_PX = 6;

/**
 * Draws one full frame.
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} state engine state: mode, ghost, world, power, score
 * @param {object} [opts]
 * @param {number} [opts.t] animation clock in seconds, from the caller
 * @param {boolean} [opts.reducedMotion] true when prefers-reduced-motion is set
 * @param {number} [opts.best] best score kept by the client
 * @param {string} [opts.deathReason] plain reason, e.g. 'obstacle' or 'bounds'
 * @param {number} [opts.gameoverAt] value of opts.t when the game ended
 */
export function drawFrame(ctx, state, opts = {}) {
  const t = opts.t ?? 0;
  const reduced = Boolean(opts.reducedMotion);

  ctx.save();
  if (state.mode === 'gameover' && !reduced && opts.gameoverAt !== undefined) {
    const age = t - opts.gameoverAt;
    if (age >= 0 && age < SHAKE_TIME) {
      ctx.translate(Math.sin(age * 80) * SHAKE_PX, 0);
    }
  }

  drawSky(ctx, t, reduced);
  drawGraveyard(ctx, state.world);
  drawGhost(ctx, state, t);
  drawHud(ctx, state);
  ctx.restore();

  drawOverlay(ctx, state, opts);
}

/** Black sky, moon, and two fog bands. Fog holds still under reduced motion. */
function drawSky(ctx, t, reduced) {
  ctx.fillStyle = COLOURS.sky;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  ctx.fillStyle = COLOURS.moon;
  ctx.beginPath();
  ctx.arc(390, 88, 34, 0, Math.PI * 2);
  ctx.fill();

  const drift = reduced ? 0 : (t * 18) % WIDTH;
  ctx.fillStyle = COLOURS.fog;
  for (const y of [HEIGHT - FLOOR_H - 90, HEIGHT - FLOOR_H - 40]) {
    for (const dx of [-drift, WIDTH - drift]) {
      ctx.beginPath();
      ctx.ellipse(dx + WIDTH / 2, y, WIDTH / 2, 22, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.fillStyle = COLOURS.grass;
  ctx.fillRect(0, FLOOR_Y, WIDTH, FLOOR_H);
}

/** Draws every obstacle pair. The solid parts match the hitbox rects in world.js. */
function drawGraveyard(ctx, world) {
  for (const o of world.obstacles) {
    const top = { x: o.x, y: 0, w: o.w, h: o.gapY };
    const bottom = { x: o.x, y: o.gapY + o.gapH, w: o.w, h: FLOOR_Y - (o.gapY + o.gapH) };
    switch (o.kind) {
      case 'tombstone':
        drawTombstone(ctx, bottom);
        drawPlainPiece(ctx, top, COLOURS.stoneEdge);
        break;
      case 'tree':
        drawPlainPiece(ctx, bottom, COLOURS.wood);
        drawDeadTree(ctx, top);
        break;
      case 'bats':
        drawPlainPiece(ctx, top, COLOURS.stone);
        drawBats(ctx, bottom);
        break;
      case 'gate':
        drawGate(ctx, top, COLOURS.stoneEdge);
        drawGate(ctx, bottom, COLOURS.stoneEdge);
        break;
      default:
        drawPlainPiece(ctx, top, COLOURS.stone);
        drawPlainPiece(ctx, bottom, COLOURS.stone);
    }
  }
}

function drawPlainPiece(ctx, r, colour) {
  ctx.fillStyle = colour;
  ctx.fillRect(r.x, r.y, r.w, r.h);
}

function drawTombstone(ctx, r) {
  const top = Math.max(r.y, FLOOR_Y - 96);
  ctx.fillStyle = COLOURS.stone;
  ctx.beginPath();
  ctx.moveTo(r.x, FLOOR_Y);
  ctx.lineTo(r.x, top + r.w / 2);
  ctx.arc(r.x + r.w / 2, top + r.w / 2, r.w / 2, Math.PI, 0);
  ctx.lineTo(r.x + r.w, FLOOR_Y);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = COLOURS.stoneEdge;
  ctx.lineWidth = 2;
  ctx.stroke();
  // The cross is only decoration. Hitboxes stay the plain rect.
  ctx.fillStyle = COLOURS.stoneEdge;
  ctx.fillRect(r.x + r.w / 2 - 2, top + 12, 4, 20);
  ctx.fillRect(r.x + r.w / 2 - 9, top + 18, 18, 4);
  // Fill the rest of the hitbox so the solid area matches the collision rect.
  ctx.fillStyle = COLOURS.stone;
  ctx.fillRect(r.x, r.y, r.w, Math.max(0, top - r.y));
}

function drawDeadTree(ctx, r) {
  ctx.strokeStyle = COLOURS.wood;
  ctx.lineWidth = 4;
  const cx = r.x + r.w / 2;
  ctx.beginPath();
  ctx.moveTo(cx, r.h);
  ctx.lineTo(cx, r.h * 0.4);
  ctx.moveTo(cx, r.h * 0.6);
  ctx.lineTo(r.x + 4, r.h * 0.2);
  ctx.moveTo(cx, r.h * 0.5);
  ctx.lineTo(r.x + r.w - 4, r.h * 0.15);
  ctx.stroke();
}

function drawBats(ctx, r) {
  ctx.fillStyle = COLOURS.bat;
  for (let i = 0; i < 2; i++) {
    const cx = r.x + (i === 0 ? r.w * 0.3 : r.w * 0.7);
    const cy = r.y + r.h * 0.4;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx - 14, cy - 8);
    ctx.lineTo(cx - 6, cy + 4);
    ctx.lineTo(cx, cy + 10);
    ctx.lineTo(cx + 6, cy + 4);
    ctx.lineTo(cx + 14, cy - 8);
    ctx.closePath();
    ctx.fill();
  }
}

function drawGate(ctx, r, colour) {
  ctx.fillStyle = colour;
  ctx.fillRect(r.x, r.y, r.w, 6);
  ctx.fillRect(r.x, r.y + r.h - 6, r.w, 6);
  for (let x = r.x + 6; x < r.x + r.w - 4; x += 12) {
    ctx.fillRect(x, r.y, 4, r.h);
  }
}

/**
 * Kiro-style ghost: rounded dome, wavy hem, two eyes. Drawn from paths only.
 * Tilts with vertical speed. Phase mode draws it translucent with a glow.
 */
function drawGhost(ctx, state, t) {
  const g = state.ghost;
  const half = GHOST_SIZE / 2;
  const cx = GHOST_X + half;
  const cy = g.y + half;
  const tilt = Math.max(-0.5, Math.min(0.5, g.vy / 800));
  const phasing = state.power.state === 'active';
  const grace = state.power.state === 'cooldown' && state.power.graceLeft > 0;

  // Grace blink: alpha switches on and off, so the ghost still reads as solid.
  let alpha = 1;
  if (phasing) alpha = 0.45;
  if (grace) alpha = Math.floor(t * GRACE_BLINK_SWITCHES) % 2 === 0 ? 1 : 0.3;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(tilt);
  ctx.globalAlpha = alpha;
  if (phasing) {
    ctx.shadowColor = COLOURS.phaseGlow;
    ctx.shadowBlur = 18;
  }

  ghostPath(ctx, GHOST_SIZE);
  ctx.fillStyle = COLOURS.ghost;
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.fillStyle = COLOURS.ghostEye;
  ctx.beginPath();
  ctx.arc(-half * 0.3, -half * 0.05, half * 0.11, 0, Math.PI * 2);
  ctx.arc(half * 0.3, -half * 0.05, half * 0.11, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function ghostPath(ctx, size) {
  const h = size / 2;
  const hemY = h * 0.5;
  const bumps = 3;
  const bw = (2 * h) / bumps;
  ctx.beginPath();
  ctx.moveTo(-h, size * 0.1);
  ctx.arc(0, size * 0.1, h, Math.PI, 0);
  ctx.lineTo(h, hemY);
  for (let i = 0; i < bumps; i++) {
    const endX = h - (i + 1) * bw;
    const ctrlX = h - (i + 0.5) * bw;
    ctx.quadraticCurveTo(ctrlX, hemY + h * 0.35, endX, hemY);
  }
  ctx.closePath();
}

/** HUD: score in pumpkin orange and the power meter with its plain label. */
function drawHud(ctx, state) {
  ctx.textBaseline = 'top';
  ctx.fillStyle = COLOURS.score;
  ctx.font = `bold 28px ${FONT}`;
  ctx.fillText(`${state.score}`, 12, 10);

  const p = state.power;
  let fill = 1;
  let colour = COLOURS.powerReady;
  let label = 'POWER READY';
  if (p.state === 'active') {
    fill = Math.max(0, p.remaining / PHASE_DURATION);
    colour = COLOURS.powerActive;
    label = `PHASE ${Math.ceil(p.remaining)}s`;
  } else if (p.state === 'cooldown') {
    fill = 0;
    colour = COLOURS.powerCooldown;
    label = `COOLDOWN ${Math.ceil(p.remaining)}s`;
  }
  // Ready keeps the meter full. Phase drains it, cooldown leaves it empty.
  ctx.strokeStyle = COLOURS.note;
  ctx.lineWidth = 1;
  ctx.strokeRect(12.5, 48.5, 120, 10);
  ctx.fillStyle = colour;
  ctx.fillRect(13, 49, Math.max(0, 119 * fill), 9);
  ctx.font = `12px ${FONT}`;
  ctx.fillStyle = COLOURS.note;
  ctx.fillText(label, 12, 62);
}

/** Centered text for ready, paused and game over. Each themed line has its plain fact. */
function drawOverlay(ctx, state, opts) {
  const lines = overlayLines(state, opts);
  if (!lines) return;
  ctx.save();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.62)';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let y = HEIGHT / 2 - (lines.length - 1) * 22;
  for (const line of lines) {
    ctx.font = `${line.size ?? 18}px ${FONT}`;
    ctx.fillStyle = line.colour ?? COLOURS.text;
    ctx.fillText(line.text, WIDTH / 2, y);
    y += 44;
  }
  ctx.restore();
}

/**
 * Plain text for each overlay. Exported so the DOM layer can mirror it for screen readers.
 * @returns {Array<{ text: string, colour?: string, size?: number }>|null}
 */
export function overlayLines(state, opts = {}) {
  switch (state.mode) {
    case 'ready':
      return [
        { text: 'The ghost waits in the dark.', colour: COLOURS.note, size: 16 },
        { text: 'READY - press Space or tap to flip', size: 18 },
      ];
    case 'paused':
      return [
        { text: 'PAUSED - press Esc or Enter to resume', size: 18 },
      ];
    case 'gameover': {
      const best = opts.best ?? state.score;
      const reason = opts.deathReason ? `reason: ${opts.deathReason}` : '';
      return [
        { text: `GAME OVER - score ${state.score} (best ${best})`, colour: COLOURS.danger, size: 22 },
        { text: reason, colour: COLOURS.note, size: 14 },
        { text: 'Press Space, Enter or Restart to try again', colour: COLOURS.ask, size: 16 },
      ].filter((l) => l.text !== '');
    }
    default:
      return null;
  }
}
