// Tests for public/src/api.js: score fetch wrapper and localStorage fallback (R4.3 to R4.5).
import { describe, it, expect, vi } from 'vitest';
import {
  BEST_KEY,
  NAME_KEY,
  SCORES_KEY,
  readBest,
  readName,
  postScore,
  getScores,
} from '../public/src/api.js';

// Minimal in-memory Storage stand-in.
function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    dump: () => Object.fromEntries(data),
  };
}

const okResponse = { ok: true, status: 201 };

describe('api: postScore', () => {
  it('posts name and score to /api/scores and returns ok on success', async () => {
    const fetch = vi.fn(async () => okResponse);
    const res = await postScore('CASPER', 7, { fetch, storage: memoryStorage() });
    expect(res).toEqual({ ok: true, status: 201 });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('/api/scores');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ name: 'CASPER', score: 7 });
  });

  it('keeps the best score in localStorage when the server answers with an error (R4.5)', async () => {
    const storage = memoryStorage({ [BEST_KEY]: '3' });
    const fetch = vi.fn(async () => ({ ok: false, status: 503 }));
    const res = await postScore('GHOST', 9, { fetch, storage });
    expect(res).toBeNull();
    expect(storage.dump()[BEST_KEY]).toBe('9');
  });

  it('keeps the best score when the network is down (R4.5)', async () => {
    const storage = memoryStorage();
    const fetch = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    const res = await postScore('GHOST', 4, { fetch, storage });
    expect(res).toBeNull();
    expect(readBest(storage)).toBe(4);
  });

  it('does not lower a stored best score after a failed request', async () => {
    const storage = memoryStorage({ [BEST_KEY]: '12' });
    const fetch = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    await postScore('GHOST', 5, { fetch, storage });
    expect(readBest(storage)).toBe(12);
  });

  it('uses the stored name when no name is given', async () => {
    const storage = memoryStorage({ [NAME_KEY]: '  ECTO  ' });
    const fetch = vi.fn(async () => okResponse);
    await postScore(undefined, 2, { fetch, storage });
    expect(JSON.parse(fetch.mock.calls[0][1].body).name).toBe('ECTO');
  });
});

describe('api: getScores', () => {
  it('returns the list from the server and caches it in localStorage', async () => {
    const list = [{ name: 'A', score: 5 }];
    const storage = memoryStorage();
    const fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => list }));
    expect(await getScores({ fetch, storage })).toEqual(list);
    expect(JSON.parse(storage.dump()[SCORES_KEY])).toEqual(list);
  });

  it('returns null and leaves storage alone when the request fails (R4.5)', async () => {
    const storage = memoryStorage();
    const fetch = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    expect(await getScores({ fetch, storage })).toBeNull();
    expect(storage.dump()).toEqual({});
  });

  it('returns null for a non-list answer', async () => {
    const fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ oops: 1 }) }));
    expect(await getScores({ fetch, storage: memoryStorage() })).toBeNull();
  });
});

describe('api: readName and readBest', () => {
  it('falls back to GHOST and 0 when storage is empty', () => {
    expect(readName(memoryStorage())).toBe('GHOST');
    expect(readBest(memoryStorage())).toBe(0);
  });

  it('cuts a stored name to 12 characters', () => {
    expect(readName(memoryStorage({ [NAME_KEY]: 'ABCDEFGHIJKLMNOP' }))).toHaveLength(12);
  });
});
