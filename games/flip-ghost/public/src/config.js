// All tunable numbers for Flip Ghost. Values follow design.md, "Config".
// Units: seconds, pixels, px/s, px/s^2 unless the name says otherwise.

export const STEP = 1 / 60;            // seconds per simulation step
export const WIDTH = 480;              // logical canvas width, px
export const HEIGHT = 640;             // logical canvas height, px
export const GRAVITY = 1400;           // px/s^2
export const FLIP_IMPULSE = -420;      // px/s set on flip
export const MAX_FALL = 600;           // px/s cap
export const SPEED = 140;              // obstacle px/s
export const SPAWN_EVERY = 1.7;        // s between obstacle pairs
export const GAP_MIN = 150;            // px
export const GAP_MAX = 190;            // px
export const GHOST_X = 120;            // px, fixed
export const GHOST_SIZE = 40;          // px sprite
export const HITBOX_INSET = 6;         // px each side
export const PHASE_DURATION = 10;      // s
export const COOLDOWN_DURATION = 20;   // s, starts when the phase ends
export const PHASE_GRACE = 0.5;        // s, collisions stay off for this long after a phase
export const FLOOR_H = 60;             // px ground band

export const config = Object.freeze({
  STEP,
  WIDTH,
  HEIGHT,
  GRAVITY,
  FLIP_IMPULSE,
  MAX_FALL,
  SPEED,
  SPAWN_EVERY,
  GAP_MIN,
  GAP_MAX,
  GHOST_X,
  GHOST_SIZE,
  HITBOX_INSET,
  PHASE_DURATION,
  COOLDOWN_DURATION,
  PHASE_GRACE,
  FLOOR_H,
});
