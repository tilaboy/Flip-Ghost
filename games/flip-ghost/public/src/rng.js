// Seeded pseudo-random generator (mulberry32). Pure, no DOM access.

/**
 * Create a seeded generator. Same seed gives the same sequence.
 * @param {number} seed any number; it is coerced to an unsigned 32-bit integer
 * @returns {() => number} function returning floats in [0, 1)
 */
export function createRng(seed) {
  let a = Number(seed) >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
