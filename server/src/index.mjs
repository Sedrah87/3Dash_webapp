/**
 * 3Dash Shared – add-on server.
 *
 * - serves the built SPA
 * - stores the shared config and 3D model in DATA_DIR (/data in the add-on)
 * - proxies the Home Assistant WebSocket and injects the Supervisor token, so
 *   no access token ever reaches a browser
 */
import { createServer } from 'node:http';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, open, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 8099);
const WWW = path.resolve(process.env.WWW_DIR ?? path.join(HERE, 'www'));
const DATA = path.resolve(process.env.DATA_DIR ?? '/data');
const HA_WS = process.env.HA_WS_URL ?? 'ws://supervisor/core/websocket';
const TOKEN = process.env.SUPERVISOR_TOKEN ?? process.env.HA_TOKEN ?? '';
// Only the Supervisor's ingress gateway may connect; it has authenticated the user.
const ALLOWED = (process.env.ALLOWED_IPS ?? '172.30.32.2').split(',').map((s) => s.trim());

const CONFIG_FILE = path.join(DATA, 'config.json');
const MODEL_FILE = path.join(DATA, 'model.glb');
const MAX_CONFIG = 10 * 1024 * 1024;
const MAX_MODEL = 500 * 1024 * 1024;

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary',
};

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

/* ── Storage ── */

let config = null;
let modelTag = 'none';

const hash = (s) => createHash('sha256').update(s).digest('hex').slice(0, 16);
const revision = () => `${config ? hash(JSON.stringify(config)) : 'none'}-${modelTag}`;

async function loadModelTag() {
  try {
    const s = await stat(MODEL_FILE);
    modelTag = `${s.size.toString(16)}.${Math.round(s.mtimeMs).toString(16)}`;
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
    modelTag = 'none';
  }
}

async function loadStorage() {
  await mkdir(DATA, { recursive: true });
  try {
    config = JSON.parse(await readFile(CONFIG_FILE, 'utf8'));
  } catch (e) {
    // A damaged file must not look like "no config": that would invite a new
    // setup which then overwrites it.
    if (e.code !== 'ENOENT') throw new Error(`Cannot read ${CONFIG_FILE}: ${e.message}`);
  }
  await loadModelTag();
}

/** Run writes one after another so two devices cannot interleave. */
let queue = Promise.resolve();
function exclusive(fn) {
  const run = queue.then(fn);
  queue = run.catch(() => {});
  return run;
}

async function writeConfig(next) {
  const tmp = `${CONFIG_FILE}.${randomUUID()}.tmp`;
  try {
    await writeFile(tmp, JSON.stringify(next));
    await rename(tmp, CONFIG_FILE);
  } catch (e) {
    await rm(tmp, { force: true });
    throw e;
  }
  config = next;
}

/* ── HTTP helpers ── */

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function readJsonObject(req) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > MAX_CONFIG) throw new HttpError(413, 'Config too large');
    chunks.push(c);
  }
  let body;
  try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new HttpError(400, 'Invalid JSON'); }
  if (body === null || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'Expected a JSON object');
  return body;
}

async function receiveModel(req) {
  const tmp = `${MODEL_FILE}.${randomUUID()}.tmp`;
  let size = 0;
  const limit = new Transform({
    transform(chunk, _enc, cb) {
      size += chunk.length;
      cb(size > MAX_MODEL ? new HttpError(413, 'Model too large') : null, chunk);
    },
  });
  try {
    await pipeline(req, limit, createWriteStream(tmp));
    const fh = await open(tmp);
    const head = Buffer.alloc(12);
    await fh.read(head, 0, 12, 0);
    await fh.close();
    if (head.toString('latin1', 0, 4) !== 'glTF' || head.readUInt32LE(8) !== size) {
      throw new HttpError(400, 'Not a complete .glb file');
    }
    await exclusive(async () => { await rename(tmp, MODEL_FILE); await loadModelTag(); });
  } finally {
    await rm(tmp, { force: true });
  }
}

/* ── API ── */

async function handleApi(req, res, route) {
  const m = req.method;

  if (route === 'revision' && m === 'GET') return sendJson(res, 200, { revision: revision() });

  if (route === 'config') {
    if (m === 'GET') return sendJson(res, 200, { config, revision: revision() });
    if (m === 'PATCH' || m === 'PUT') {
      const body = await readJsonObject(req);
      return exclusive(async () => {
        const previous = revision();
        await writeConfig(m === 'PUT' ? body : { ...(config ?? {}), ...body });
        sendJson(res, 200, { previous, revision: revision() });
      });
    }
    if (m === 'DELETE') {
      return exclusive(async () => {
        const previous = revision();
        await rm(CONFIG_FILE, { force: true });
        config = null;
        sendJson(res, 200, { previous, revision: revision() });
      });
    }
  }

  if (route === 'model') {
    if (m === 'GET' || m === 'HEAD') {
      if (modelTag === 'none') throw new HttpError(404, 'No model');
      const etag = `"${modelTag}"`;
      const headers = { ETag: etag, 'Cache-Control': 'private, no-cache' };
      if (req.headers['if-none-match']?.includes(etag)) { res.writeHead(304, headers); return res.end(); }
      const { size } = await stat(MODEL_FILE);
      res.writeHead(200, { ...headers, 'Content-Type': MIME['.glb'], 'Content-Length': size });
      if (m === 'HEAD') return res.end();
      return pipeline(createReadStream(MODEL_FILE), res);
    }
    // POST: the Supervisor only streams POST bodies, others are capped at 16 MB
    if (m === 'POST') {
      const previous = revision();
      await receiveModel(req);
      return sendJson(res, 200, { previous, revision: revision() });
    }
    if (m === 'DELETE') {
      return exclusive(async () => {
        const previous = revision();
        await rm(MODEL_FILE, { force: true });
        await loadModelTag();
        sendJson(res, 200, { previous, revision: revision() });
      });
    }
  }

  throw new HttpError(404, 'Not found');
}

/* ── Static files ── */

async function handleStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Method not allowed');
  const file = path.join(WWW, pathname === '/' ? 'index.html' : pathname);
  if (!file.startsWith(WWW + path.sep)) throw new HttpError(404, 'Not found');
  let s;
  try { s = await stat(file); } catch { throw new HttpError(404, 'Not found'); }
  if (!s.isFile()) throw new HttpError(404, 'Not found');
  res.writeHead(200, {
    'Content-Type': MIME[path.extname(file)] ?? 'application/octet-stream',
    'Content-Length': s.size,
    'Cache-Control': pathname.startsWith('/assets/') ? 'private, max-age=31536000, immutable' : 'no-cache',
  });
  if (req.method === 'HEAD') return res.end();
  return pipeline(createReadStream(file), res);
}

const allowed = (req) => {
  const ip = (req.socket.remoteAddress ?? '').replace(/^::ffff:/, '');
  return ALLOWED.includes('*') || ALLOWED.includes(ip);
};

const server = createServer(async (req, res) => {
  try {
    if (!allowed(req)) throw new HttpError(403, 'Forbidden');
    let pathname;
    try { pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { throw new HttpError(400, 'Bad request'); }
    if (pathname.startsWith('/api/')) await handleApi(req, res, pathname.slice(5));
    else await handleStatic(req, res, pathname);
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    if (status === 500 && e.code !== 'ERR_STREAM_PREMATURE_CLOSE') console.error(`${req.method} ${req.url}:`, e);
    if (!res.headersSent) sendJson(res, status, { error: status === 500 ? 'Internal error' : e.message });
    else res.destroy();
  }
});

/* ── Home Assistant WebSocket proxy ── */

// The Supervisor token has more rights than the person in front of the screen,
// so only what the dashboard needs gets through.
const TYPES = new Set(['ping', 'get_states', 'subscribe_events', 'call_service', 'history/history_during_period', 'config/area_registry/list',
  'media_player/browse_media', 'media_player/search_media']);
const BLOCKED_DOMAINS = new Set(['hassio', 'backup', 'shell_command', 'python_script', 'recorder', 'system_log', 'logger', 'frontend']);
const CORE_SERVICES = new Set(['turn_on', 'turn_off', 'toggle', 'update_entity']);

function permitted(msg) {
  if (!TYPES.has(msg?.type)) return false;
  if (msg.type === 'subscribe_events') return msg.event_type === 'state_changed';
  if (msg.type !== 'call_service') return true;
  if (BLOCKED_DOMAINS.has(msg.domain)) return false;
  return msg.domain !== 'homeassistant' || CORE_SERVICES.has(msg.service);
}

const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });

server.on('upgrade', (req, socket, head) => {
  const { pathname } = new URL(req.url, 'http://x');
  if (!allowed(req) || pathname !== '/api/ws') { socket.end('HTTP/1.1 403 Forbidden\r\n\r\n'); return; }
  wss.handleUpgrade(req, socket, head, bridge);
});

function bridge(client) {
  const upstream = new WebSocket(HA_WS, { maxPayload: 256 * 1024 * 1024 });
  let authed = false;
  const closeBoth = () => { client.close(); upstream.close(); };

  upstream.on('message', (data) => client.readyState === WebSocket.OPEN && client.send(data.toString()));
  upstream.on('close', closeBoth);
  upstream.on('error', (e) => { console.error('Home Assistant connection:', e.message); closeBoth(); });
  client.on('close', closeBoth);
  client.on('error', closeBoth);

  client.on('message', (data) => {
    if (upstream.readyState !== WebSocket.OPEN) return;
    let msg;
    try { msg = JSON.parse(data.toString()); } catch { return closeBoth(); }
    if (!authed) {
      if (msg?.type !== 'auth') return closeBoth();
      authed = true;
      upstream.send(JSON.stringify({ type: 'auth', access_token: TOKEN }));
      return;
    }
    if (permitted(msg)) { upstream.send(JSON.stringify(msg)); return; }
    client.send(JSON.stringify({
      id: msg?.id, type: 'result', success: false,
      error: { code: 'not_allowed', message: 'Not allowed by 3Dash Shared' },
    }));
  });
}

await loadStorage();
server.listen(PORT, () => console.log(`3Dash Shared listening on ${PORT}, data in ${DATA}`));
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => process.exit(0));
