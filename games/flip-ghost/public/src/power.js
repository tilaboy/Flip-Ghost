// Superpower (phase-through) state machine.
//
//   ready --use()--> active (PHASE_DURATION) --> cooldown (COOLDOWN_DURATION) --> ready
//
// The 0.5 s grace (PHASE_GRACE) starts when phase mode ends and runs inside the
// first part of the cooldown. Time only moves through tick(), so a paused or
// non-playing game that does not call tick() freezes every timer.
//
// The module has no DOM access and reads no wall-clock time.

const EPS = 1e-9;

// The durations come from config.js. They are kept here, out of the power object,
// so createPower() returns exactly { state, remaining, graceLeft }.
const configs = new WeakMap();

/**
 * @param {{ PHASE_DURATION: number, COOLDOWN_DURATION: number, PHASE_GRACE: number }} config
 * @returns {{ state: 'ready'|'active'|'cooldown', remaining: number, graceLeft: number }}
 */
export function createPower(config) {
  const power = { state: 'ready', remaining: 0, graceLeft: 0 };
  configs.set(power, {
    phaseDuration: config.PHASE_DURATION,
    cooldownDuration: config.COOLDOWN_DURATION,
    grace: config.PHASE_GRACE,
  });
  return power;
}

/**
 * Starts phase mode. Only legal from `ready`.
 * @returns {boolean} true when phase mode started.
 */
export function use(power) {
  if (power.state !== 'ready') return false;
  const cfg = configs.get(power);
  power.state = 'active';
  power.remaining = cfg.phaseDuration;
  power.graceLeft = 0;
  return true;
}

/**
 * Advances simulated time by dt seconds. A single tick can cross several
 * transitions (for example the end of phase mode and part of the cooldown), so
 * leftover time carries over to the next state.
 * @param {number} dt seconds of simulated time, normally STEP.
 */
export function tick(power, dt) {
  const cfg = configs.get(power);
  let left = dt;

  while (left > EPS) {
    if (power.state === 'active') {
      const used = Math.min(left, power.remaining);
      power.remaining -= used;
      left -= used;
      if (power.remaining <= EPS) {
        power.state = 'cooldown';
        power.remaining = cfg.cooldownDuration;
        power.graceLeft = cfg.grace;
      }
    } else if (power.state === 'cooldown') {
      const used = Math.min(left, power.remaining);
      power.remaining -= used;
      power.graceLeft = Math.max(0, power.graceLeft - used);
      left -= used;
      if (power.remaining <= EPS) {
        power.state = 'ready';
        power.remaining = 0;
        power.graceLeft = 0;
      }
    } else {
      // ready: nothing to count down.
      break;
    }
  }
}

/**
 * True while obstacle collisions are off: during phase mode and its grace.
 */
export function isPhasing(power) {
  return power.state === 'active' || power.graceLeft > 0;
}

/**
 * Returns the power to `ready`. Used when the game restarts.
 */
export function reset(power) {
  power.state = 'ready';
  power.remaining = 0;
  power.graceLeft = 0;
}
