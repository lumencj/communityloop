// CommunityLoop local server. No dependencies: plain Node 18+.
// - Serves the built app from dist/ (run `npm run build` first).
// - Optional AI: if ANTHROPIC_API_KEY is set, POST /api/sample forwards prompts to the Anthropic
//   Messages API. The key stays on this server and is never sent to the browser.
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(fileURLToPath(import.meta.url));

// Load a .env file if there is one (KEY=value lines). Real environment variables win.
const envFile = path.join(root, '.env');
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !line.trim().startsWith('#') && process.env[m[1]] === undefined) {
      process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
    }
  }
}

const MODELS = {
  quick: process.env.ANTHROPIC_MODEL_QUICK || 'claude-haiku-5-5',
  default: process.env.ANTHROPIC_MODEL_DEFAULT || 'claude-sonnet-5-5',
};
const MAX_BODY = 20 * 1024 * 1024; // flyer photos are sent as base64
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.json': 'application/json' };

function send(res, status, body, type = 'application/json') {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(Object.assign(new Error('Request too large'), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

// Pulls the first JSON object or array out of a model reply (it may add a code fence or a sentence).
export function extractJSON(text) {
  const t = String(text || '').replace(/```(?:json)?/gi, '').trim();
  try { return JSON.parse(t); } catch {}
  const start = t.search(/[[{]/);
  if (start < 0) throw new Error('No JSON in AI reply');
  const open = t[start], close = open === '{' ? '}' : ']';
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < t.length; i++) {
    const ch = t[i];
    if (inStr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inStr = false; continue; }
    if (ch === '"') inStr = true;
    else if (ch === open) depth++;
    else if (ch === close && --depth === 0) return JSON.parse(t.slice(start, i + 1));
  }
  throw new Error('Incomplete JSON in AI reply');
}

function imageBlock(dataURL) {
  const m = /^data:(image\/(?:png|jpeg|gif|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataURL));
  if (!m) throw Object.assign(new Error('Images must be PNG, JPEG, GIF or WebP data URLs'), { status: 400 });
  return { type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } };
}

async function handleSample(req, res) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return send(res, 503, { error: 'AI is off. Set ANTHROPIC_API_KEY to turn it on.' });
  let input;
  try { input = JSON.parse(await readBody(req)); } catch (e) { return send(res, e.status || 400, { error: e.status ? e.message : 'Body must be JSON' }); }
  if (!input || typeof input.prompt !== 'string' || !input.prompt.trim()) return send(res, 400, { error: 'prompt is required' });

  let content;
  try { content = [...(input.images || []).map(imageBlock), { type: 'text', text: input.prompt }]; }
  catch (e) { return send(res, e.status || 400, { error: e.message }); }

  const base = (process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com').replace(/\/$/, '');
  let upstream;
  try {
    upstream = await fetch(base + '/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: MODELS[input.modelTier] || MODELS.default,
        max_tokens: 2048,
        messages: [{ role: 'user', content }],
      }),
    });
  } catch (e) {
    return send(res, 502, { error: 'Could not reach the Anthropic API: ' + e.message });
  }
  const data = await upstream.json().catch(() => ({}));
  if (!upstream.ok) {
    const msg = (data.error && data.error.message) || `Anthropic API error ${upstream.status}`;
    return send(res, upstream.status === 429 ? 429 : 502, { error: msg });
  }
  const text = (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
  if (!input.json) return send(res, 200, { text });
  try { return send(res, 200, { text, json: extractJSON(text) }); }
  catch (e) { return send(res, 502, { error: e.message, text }); }
}

async function serveStatic(req, res, distDir) {
  const url = new URL(req.url, 'http://localhost');
  let rel = decodeURIComponent(url.pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.join(distDir, path.normalize(rel).replace(/^([/\\])+/, ''));
  if (!file.startsWith(distDir + path.sep)) return send(res, 403, 'Forbidden', 'text/plain');
  try {
    if (!(await stat(file)).isFile()) throw new Error('not a file');
    return send(res, 200, await readFile(file), TYPES[path.extname(file)] || 'application/octet-stream');
  } catch {
    if (rel === '/index.html') return send(res, 500, 'dist/index.html not found. Run "npm run build" first.', 'text/plain');
    return send(res, 404, 'Not found', 'text/plain');
  }
}

export function createServer({ distDir = path.join(root, 'dist') } = {}) {
  return http.createServer(async (req, res) => {
    try {
      if (req.url === '/api/status' && req.method === 'GET') return send(res, 200, { ai: !!process.env.ANTHROPIC_API_KEY });
      if (req.url === '/api/sample') {
        if (req.method !== 'POST') return send(res, 405, { error: 'Use POST' });
        return await handleSample(req, res);
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed', 'text/plain');
      return await serveStatic(req, res, distDir);
    } catch (e) {
      console.error(e);
      if (!res.headersSent) send(res, 500, { error: 'Server error' });
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 5173;
  const host = process.env.HOST || '127.0.0.1';
  createServer().listen(port, host, () => {
    console.log(`CommunityLoop is running at http://${host === '0.0.0.0' ? 'localhost' : host}:${port}`);
    console.log(process.env.ANTHROPIC_API_KEY
      ? `AI features: ON (models ${MODELS.quick} and ${MODELS.default})`
      : 'AI features: OFF (set ANTHROPIC_API_KEY in .env to turn them on)');
  });
}
