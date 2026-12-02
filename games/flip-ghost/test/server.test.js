// Tests for server.js: static files, path safety, score API, validation,
// persistence and headers. Uses a temp folder and port 0 on 127.0.0.1.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createServer } from '../server.js';

let tmp;
let publicDir;
let scoresFile;
let servers;

beforeEach(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'flip-ghost-'));
  publicDir = path.join(tmp, 'public');
  scoresFile = path.join(tmp, 'data', 'scores.json');
  await fs.mkdir(path.join(publicDir, 'src'), { recursive: true });
  await fs.writeFile(path.join(publicDir, 'index.html'), '<!doctype html><title>Flip Ghost</title>');
  await fs.writeFile(path.join(publicDir, 'src', 'x.js'), 'export const x = 1;');
  await fs.writeFile(path.join(publicDir, 'style.css'), 'body{}');
  await fs.writeFile(path.join(publicDir, 'note.txt'), 'plain text, not served');
  // A file next to public/, reachable only by escaping it.
  await fs.writeFile(path.join(tmp, 'secret.html'), 'TOP SECRET');
  servers = [];
});

afterEach(async () => {
  await Promise.all(servers.map((s) => new Promise((r) => s.close(r))));
  await fs.rm(tmp, { recursive: true, force: true });
});

async function start(opts = {}) {
  const server = createServer({ publicDir, scoresFile, ...opts });
  servers.push(server);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return { server, base: `http://127.0.0.1:${port}` };
}

// Sends a raw request so the path is not normalised by the client.
function rawGet(base, rawPath) {
  const { port } = new URL(base);
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: rawPath, method: 'GET' }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    req.end();
  });
}

function post(base, rawBody, contentType = 'application/json') {
  return fetch(`${base}/api/scores`, {
    method: 'POST',
    headers: { 'content-type': contentType },
    body: rawBody,
  });
}

const valid = (name, score) => JSON.stringify({ name, score });

describe('static files (R7.1, R7.2)', () => {
  it('serves index.html at /', async () => {
    const { base } = await start();
    const res = await fetch(`${base}/`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(await res.text()).toContain('<title>Flip Ghost</title>');
  });

  it('serves nested js and css files with their content types', async () => {
    const { base } = await start();
    const js = await fetch(`${base}/src/x.js`);
    expect(js.status).toBe(200);
    expect(js.headers.get('content-type')).toBe('text/javascript; charset=utf-8');
    const css = await fetch(`${base}/style.css`);
    expect(css.headers.get('content-type')).toBe('text/css; charset=utf-8');
  });

  it('answers 404 for a missing file and for a file type it does not serve', async () => {
    const { base } = await start();
    expect((await fetch(`${base}/nope.html`)).status).toBe(404);
    expect((await fetch(`${base}/note.txt`)).status).toBe(404);
  });
});

describe('path safety (R7.3)', () => {
  it('answers 404 for a ../ escape, even when it is percent-encoded', async () => {
    const { base } = await start();
    for (const p of ['/../secret.html', '/%2e%2e/secret.html', '/..%2fsecret.html', '/%2e%2e%2fsecret.html']) {
      const res = await rawGet(base, p);
      expect(res.status, p).toBe(404);
      expect(res.body, p).not.toContain('TOP SECRET');
    }
  });

  it('answers 404 for a NUL byte and for a bad percent-encoding', async () => {
    const { base } = await start();
    expect((await rawGet(base, '/index.html%00.png')).status).toBe(404);
    expect((await rawGet(base, '/%E0%A4%A')).status).toBe(404);
  });

  it('answers 404 for a directory path', async () => {
    const { base } = await start();
    expect((await rawGet(base, '/src')).status).toBe(404);
  });
});

describe('GET /api/scores (R7.6)', () => {
  it('answers an empty JSON list when no scores are stored yet', async () => {
    const { base } = await start();
    const res = await fetch(`${base}/api/scores`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/json; charset=utf-8');
    expect(await res.json()).toEqual([]);
  });

  it('returns the top 10 entries, highest score first', async () => {
    const { base } = await start();
    for (let i = 0; i < 12; i++) {
      const res = await post(base, valid(`G${i}`, i * 10));
      expect(res.status).toBe(201);
    }
    const list = await (await fetch(`${base}/api/scores`)).json();
    expect(list).toHaveLength(10);
    expect(list.map((e) => e.score)).toEqual([110, 100, 90, 80, 70, 60, 50, 40, 30, 20]);
    expect(list[0]).toEqual({ name: 'G11', score: 110, at: expect.any(String) });
  });
});

describe('POST /api/scores valid input (R7.4)', () => {
  it('stores the entry and answers 201', async () => {
    const { base } = await start();
    const res = await post(base, valid('Casper', 7));
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ok: true });
    const list = await (await fetch(`${base}/api/scores`)).json();
    expect(list).toEqual([{ name: 'Casper', score: 7, at: expect.any(String) }]);
  });

  it('accepts the boundary values: 1-char name, 12-char name, scores 0 and 9999', async () => {
    const { base } = await start();
    expect((await post(base, valid('A', 0))).status).toBe(201);
    expect((await post(base, valid('ABCDEFGHIJKL', 9999))).status).toBe(201);
  });
});

describe('POST /api/scores validation (R7.5)', () => {
  const bad = [
    ['missing name', JSON.stringify({ score: 5 })],
    ['empty name', valid('', 5)],
    ['name of only spaces', valid('   ', 5)],
    ['name longer than 12 characters', valid('ABCDEFGHIJKLM', 5)],
    ['name with a control character', valid('bad\u0007name', 5)],
    ['name with a non-ASCII letter', valid('Gé', 5)],
    ['name that is a number', JSON.stringify({ name: 12, score: 5 })],
    ['negative score', valid('G', -1)],
    ['fractional score', valid('G', 1.5)],
    ['score above 9999', valid('G', 10000)],
    ['score sent as a string', JSON.stringify({ name: 'G', score: '5' })],
    ['score missing', JSON.stringify({ name: 'G' })],
    ['body is an array', '[1,2]'],
    ['body is null', 'null'],
    ['body is not JSON', '{name:'],
  ];

  for (const [label, body] of bad) {
    it(`answers 400 for ${label}`, async () => {
      const { base } = await start();
      const res = await post(base, body);
      expect(res.status).toBe(400);
      expect((await res.json()).error).toEqual(expect.any(String));
    });
  }

  it('answers 400 for a body larger than 1 KB and stores nothing', async () => {
    const { base } = await start();
    const padded = JSON.stringify({ name: 'G', score: 5, pad: 'x'.repeat(2000) });
    const res = await post(base, padded);
    expect(res.status).toBe(400);
    const list = await (await fetch(`${base}/api/scores`)).json();
    expect(list).toEqual([]);
  });

  it('stores nothing after any rejected submission', async () => {
    const { base } = await start();
    await post(base, valid('G', -1));
    await post(base, valid('', 3));
    await post(base, valid('G', 10000));
    expect(await (await fetch(`${base}/api/scores`)).json()).toEqual([]);
  });
});

describe('persistence (R7.7)', () => {
  it('keeps scores across a server restart using the SCORES_FILE path', async () => {
    const first = await start();
    expect((await post(first.base, valid('Ghostly', 42))).status).toBe(201);
    await new Promise((r) => first.server.close(r));

    const second = await start();
    const list = await (await fetch(`${second.base}/api/scores`)).json();
    expect(list).toEqual([{ name: 'Ghostly', score: 42, at: expect.any(String) }]);
  });

  it('writes the JSON file and leaves no temp file behind', async () => {
    const { base } = await start();
    await post(base, valid('Ghostly', 42));
    const onDisk = JSON.parse(await fs.readFile(scoresFile, 'utf8'));
    expect(onDisk).toEqual([{ name: 'Ghostly', score: 42, at: expect.any(String) }]);
    await expect(fs.stat(`${scoresFile}.tmp`)).rejects.toThrow();
  });

  it('starts empty when the score file is not valid JSON, then rewrites it', async () => {
    await fs.mkdir(path.dirname(scoresFile), { recursive: true });
    await fs.writeFile(scoresFile, '{broken');
    const { base } = await start();
    expect(await (await fetch(`${base}/api/scores`)).json()).toEqual([]);
    expect((await post(base, valid('Fresh', 1))).status).toBe(201);
    const onDisk = JSON.parse(await fs.readFile(scoresFile, 'utf8'));
    expect(onDisk).toHaveLength(1);
  });

  it('keeps every entry when several posts arrive at the same time', async () => {
    const { base } = await start();
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) => post(base, valid(`P${i}`, i))),
    );
    expect(results.every((r) => r.status === 201)).toBe(true);
    const onDisk = JSON.parse(await fs.readFile(scoresFile, 'utf8'));
    expect(onDisk).toHaveLength(20);
  });
});

describe('headers (R7.8)', () => {
  it('sends nosniff and a Content-Type on static files, API and errors', async () => {
    const { base } = await start();
    const responses = [
      await fetch(`${base}/`),
      await fetch(`${base}/api/scores`),
      await post(base, valid('G', -1)),
      await fetch(`${base}/missing.html`),
    ];
    for (const res of responses) {
      expect(res.headers.get('x-content-type-options')).toBe('nosniff');
      expect(res.headers.get('content-type')).toMatch(/^[a-z]+\/[a-z0-9.+-]+/);
    }
  });

  it('sends no-store on the score API', async () => {
    const { base } = await start();
    const res = await fetch(`${base}/api/scores`);
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('answers 405 for an unsupported method on the score API', async () => {
    const { base } = await start();
    const res = await fetch(`${base}/api/scores`, { method: 'DELETE' });
    expect(res.status).toBe(405);
    expect(res.headers.get('allow')).toBe('GET, POST');
  });
});
