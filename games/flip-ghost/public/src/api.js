// Score API wrapper for Flip Ghost: talks to /api/scores and keeps a copy in
// localStorage when the server cannot be reached.
// Both functions catch network and HTTP errors and return null. They never throw.

export const NAME_KEY = 'flipghost.name';
export const BEST_KEY = 'flipghost.best';
export const SCORES_KEY = 'flipghost.scores';
export const DEFAULT_NAME = 'GHOST';

const ENDPOINT = '/api/scores';
const MAX_NAME = 12;

function defaultStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null; // some browsers throw when storage is blocked
  }
}

function readItem(storage, key) {
  try {
    return storage ? storage.getItem(key) : null;
  } catch {
    return null;
  }
}

function writeItem(storage, key, value) {
  try {
    if (storage) storage.setItem(key, value);
  } catch {
    // storage full or blocked: keep playing without a local copy
  }
}

/**
 * Reads the player name from localStorage. Returns DEFAULT_NAME when none is set.
 * The result is cut to 12 characters, the server limit.
 * @param {Storage | null} [storage]
 * @returns {string}
 */
export function readName(storage = defaultStorage()) {
  const raw = readItem(storage, NAME_KEY);
  const name = raw === null ? '' : raw.trim().slice(0, MAX_NAME);
  return name === '' ? DEFAULT_NAME : name;
}

/**
 * Reads the best score kept in localStorage. Returns 0 when there is none.
 * @param {Storage | null} [storage]
 * @returns {number}
 */
export function readBest(storage = defaultStorage()) {
  const n = Number(readItem(storage, BEST_KEY));
  return Number.isInteger(n) && n >= 0 ? n : 0;
}

/**
 * Sends one score to the server. On failure, keeps the best score in localStorage.
 * @param {string} [name] defaults to the name in localStorage
 * @param {number} score integer from 0 to 9999
 * @param {object} [opts]
 * @param {(url: string, init: object) => Promise<Response>} [opts.fetch]
 * @param {Storage | null} [opts.storage]
 * @returns {Promise<{ok: true, status: number} | null>} null when the request failed
 */
export async function postScore(name, score, opts = {}) {
  const storage = opts.storage === undefined ? defaultStorage() : opts.storage;
  const fetchFn = opts.fetch ?? ((url, init) => globalThis.fetch(url, init));
  const body = { name: typeof name === 'string' && name !== '' ? name : readName(storage), score };
  try {
    const res = await fetchFn(ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res || !res.ok) {
      keepBest(storage, score);
      return null;
    }
    keepBest(storage, score);
    return { ok: true, status: res.status };
  } catch {
    keepBest(storage, score);
    return null;
  }
}

/**
 * Fetches the top scores from the server. A good answer is also saved in
 * localStorage for later.
 * @param {object} [opts]
 * @param {(url: string, init?: object) => Promise<Response>} [opts.fetch]
 * @param {Storage | null} [opts.storage]
 * @returns {Promise<Array<{name: string, score: number}> | null>} null when the request failed
 */
export async function getScores(opts = {}) {
  const storage = opts.storage === undefined ? defaultStorage() : opts.storage;
  const fetchFn = opts.fetch ?? ((url, init) => globalThis.fetch(url, init));
  try {
    const res = await fetchFn(ENDPOINT, { method: 'GET' });
    if (!res || !res.ok) return null;
    const list = await res.json();
    if (!Array.isArray(list)) return null;
    writeItem(storage, SCORES_KEY, JSON.stringify(list));
    return list;
  } catch {
    return null;
  }
}

function keepBest(storage, score) {
  if (!Number.isInteger(score)) return;
  if (score > readBest(storage)) writeItem(storage, BEST_KEY, String(score));
}
