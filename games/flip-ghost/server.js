// Flip Ghost server: serves public/ over HTTP and keeps the score list.
//
// No runtime dependencies: Node built-ins only.
// `npm start` listens on PORT (default 3000) and stores scores in SCORES_FILE
// (default data/scores.json, relative to this folder).

import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

const MAX_BODY_BYTES = 1024;
const MAX_STORED = 100;
const TOP_N = 10;
const NAME_PATTERN = /^[\x20-\x7E]+$/;

const CONTENT_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
});

/**
 * Builds the HTTP server. Paths are injected so tests can use temp folders.
 * @param {{ publicDir?: string, scoresFile?: string }} [options]
 * @returns {http.Server}
 */
export function createServer(options = {}) {
  const publicDir = path.resolve(options.publicDir ?? path.join(HERE, 'public'));
  const scoresFile = path.resolve(options.scoresFile ?? path.join(HERE, 'data', 'scores.json'));
  const scores = createScoreStore(scoresFile);

  return http.createServer((req, res) => {
    route(req, res, { publicDir, scores }).catch(() => {
      if (!res.headersSent) sendJson(res, 500, { error: 'internal error' });
      else res.end();
    });
  });
}

async function route(req, res, ctx) {
  const url = new URL(req.url ?? '/', 'http://localhost');

  if (url.pathname === '/api/scores') {
    if (req.method === 'GET') return sendTopScores(res, ctx.scores);
    if (req.method === 'POST') return receiveScore(req, res, ctx.scores);
    return sendJson(res, 405, { error: 'method not allowed' }, { Allow: 'GET, POST' });
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return sendJson(res, 405, { error: 'method not allowed' }, { Allow: 'GET, HEAD' });
  }
  return serveStatic(req, res, url.pathname, ctx.publicDir);
}

// ---------- static files ----------

async function serveStatic(req, res, pathname, publicDir) {
  const relative = pathname === '/' ? 'index.html' : safeDecode(pathname);
  if (relative === null || relative.includes('\0')) return sendText(res, 404, 'Not found');

  // Resolve under publicDir, then make sure the result stays inside it.
  const full = path.resolve(publicDir, '.' + path.sep + relative.replace(/^\/+/, ''));
  if (!full.startsWith(publicDir + path.sep)) return sendText(res, 404, 'Not found');

  const type = CONTENT_TYPES[path.extname(full).toLowerCase()];
  if (!type) return sendText(res, 404, 'Not found');

  let body;
  try {
    const stat = await fs.stat(full);
    if (!stat.isFile()) return sendText(res, 404, 'Not found');
    body = await fs.readFile(full);
  } catch {
    return sendText(res, 404, 'Not found');
  }

  res.writeHead(200, {
    'Content-Type': type,
    'Content-Length': body.length,
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(req.method === 'HEAD' ? undefined : body);
}

function safeDecode(pathname) {
  try {
    return decodeURIComponent(pathname);
  } catch {
    return null;
  }
}

// ---------- score API ----------

async function sendTopScores(res, scores) {
  const list = await scores.read();
  const top = list.slice(0, TOP_N).map(({ name, score, at }) => ({ name, score, at }));
  return sendJson(res, 200, top, { 'Cache-Control': 'no-store' });
}

async function receiveScore(req, res, scores) {
  const raw = await readBody(req);
  if (raw === null) {
    return sendJson(res, 400, { error: `body must be JSON of at most ${MAX_BODY_BYTES} bytes` }, { Connection: 'close' });
  }

  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return sendJson(res, 400, { error: 'body must be valid JSON' });
  }

  const checked = validateEntry(body);
  if (checked.error) return sendJson(res, 400, { error: checked.error });

  await scores.add({ name: checked.name, score: checked.score, at: new Date().toISOString() });
  return sendJson(res, 201, { ok: true }, { 'Cache-Control': 'no-store' });
}

/**
 * Reads the request body. Resolves to the text, or null when the body is larger
 * than MAX_BODY_BYTES. A too-large body is not read further.
 */
function readBody(req) {
  return new Promise((resolve) => {
    const declared = Number(req.headers['content-length']);
    if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
      req.resume();
      resolve(null);
      return;
    }

    const chunks = [];
    let size = 0;
    let done = false;
    const finish = (value) => {
      if (done) return;
      done = true;
      resolve(value);
    };

    req.on('data', (chunk) => {
      if (done) return;
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        finish(null);
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => finish(Buffer.concat(chunks).toString('utf8')));
    req.on('error', () => finish(null));
  });
}

/**
 * Checks one score submission. Returns { name, score } when valid, or { error }.
 */
export function validateEntry(body) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'body must be a JSON object with name and score' };
  }
  const name = typeof body.name === 'string' ? body.name.trim() : null;
  if (name === null || name.length < 1 || name.length > 12 || !NAME_PATTERN.test(name)) {
    return { error: 'name must be 1 to 12 printable characters' };
  }
  if (!Number.isInteger(body.score) || body.score < 0 || body.score > 9999) {
    return { error: 'score must be an integer from 0 to 9999' };
  }
  return { name, score: body.score };
}

// ---------- persistence ----------

/**
 * Score list in one JSON file. Writes run one at a time, and each write goes to a
 * temp file that is renamed over the real file, so a reader never sees half a file.
 */
function createScoreStore(file) {
  let queue = Promise.resolve();

  async function read() {
    try {
      const parsed = JSON.parse(await fs.readFile(file, 'utf8'));
      return Array.isArray(parsed) ? parsed.filter(isStoredEntry) : [];
    } catch {
      // Missing or unreadable file: start from an empty list.
      return [];
    }
  }

  function add(entry) {
    const next = queue.then(async () => {
      const list = await read();
      list.push(entry);
      list.sort((a, b) => b.score - a.score);
      const kept = list.slice(0, MAX_STORED);
      await fs.mkdir(path.dirname(file), { recursive: true });
      const tmp = `${file}.tmp`;
      await fs.writeFile(tmp, JSON.stringify(kept, null, 2) + '\n', 'utf8');
      await fs.rename(tmp, file);
    });
    queue = next.catch(() => {});
    return next;
  }

  return { read, add };
}

function isStoredEntry(e) {
  return (
    e !== null &&
    typeof e === 'object' &&
    typeof e.name === 'string' &&
    Number.isInteger(e.score) &&
    typeof e.at === 'string'
  );
}

// ---------- responses ----------

function sendJson(res, status, value, extraHeaders = {}) {
  const body = JSON.stringify(value);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders,
  });
  res.end(body);
}

function sendText(res, status, text) {
  res.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': Buffer.byteLength(text),
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(text);
}

// ---------- entry point ----------

const isMain =
  process.argv[1] !== undefined &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isMain) {
  const port = Number(process.env.PORT ?? 3000);
  const scoresFile = process.env.SCORES_FILE;
  const server = createServer({ scoresFile });
  server.listen(port, '127.0.0.1', () => {
    console.log(`Flip Ghost listening on http://127.0.0.1:${port}`);
  });
}
