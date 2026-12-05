import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createServer, extractJSON } from '../server.mjs';

const listen = (srv) => new Promise((r) => srv.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${srv.address().port}`)));
const close = (srv) => new Promise((r) => srv.close(r));

// A stand-in for the Anthropic API so tests need no key and no network.
let fakeAPI, fakeURL, lastRequest, fakeReply;
let app, appURL, dist;

before(async () => {
  fakeAPI = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      lastRequest = { headers: req.headers, url: req.url, body: JSON.parse(body) };
      const { status, json } = fakeReply();
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(json));
    });
  });
  fakeURL = await listen(fakeAPI);
  dist = await mkdtemp(path.join(tmpdir(), 'cl-dist-'));
  await writeFile(path.join(dist, 'index.html'), '<!DOCTYPE html><title>CommunityLoop</title>');
  app = createServer({ distDir: dist });
  appURL = await listen(app);
});

after(async () => {
  await close(app); await close(fakeAPI);
  await rm(dist, { recursive: true, force: true });
});

const post = (body) => fetch(appURL + '/api/sample', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const withKey = async (fn) => {
  const saved = { ...process.env };
  process.env.ANTHROPIC_API_KEY = 'test-key';
  process.env.ANTHROPIC_BASE_URL = fakeURL;
  try { await fn(); } finally {
    for (const k of ['ANTHROPIC_API_KEY', 'ANTHROPIC_BASE_URL']) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  }
};

test('serves the built app', async () => {
  const r = await fetch(appURL + '/');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /text\/html/);
  assert.match(await r.text(), /CommunityLoop/);
});

test('blocks paths outside dist/', async () => {
  const r = await fetch(appURL + '/..%2f..%2fpackage.json');
  assert.ok([403, 404].includes(r.status));
});

test('AI is off without an API key', async () => {
  const saved = process.env.ANTHROPIC_API_KEY; delete process.env.ANTHROPIC_API_KEY;
  try {
    assert.deepEqual(await (await fetch(appURL + '/api/status')).json(), { ai: false });
    assert.equal((await post({ prompt: 'hi' })).status, 503);
  } finally { if (saved !== undefined) process.env.ANTHROPIC_API_KEY = saved; }
});

test('forwards prompts and returns parsed JSON', () => withKey(async () => {
  fakeReply = () => ({ status: 200, json: { content: [{ type: 'text', text: 'Here you go:\n```json\n{"answer":"Yes, it is free.","found":true}\n```' }] } });
  assert.deepEqual(await (await fetch(appURL + '/api/status')).json(), { ai: true });
  const r = await post({ prompt: 'Is it free?', modelTier: 'quick', json: true });
  assert.equal(r.status, 200);
  assert.deepEqual((await r.json()).json, { answer: 'Yes, it is free.', found: true });
  assert.equal(lastRequest.url, '/v1/messages');
  assert.equal(lastRequest.headers['x-api-key'], 'test-key');
  assert.equal(lastRequest.body.model, 'claude-haiku-5-5');
  assert.equal(lastRequest.body.messages[0].content.at(-1).text, 'Is it free?');
}));

test('sends flyer photos as image blocks', () => withKey(async () => {
  fakeReply = () => ({ status: 200, json: { content: [{ type: 'text', text: '{"isFlyer":true}' }] } });
  const r = await post({ prompt: 'Read this flyer', images: ['data:image/png;base64,iVBORw0KGgo='], json: true });
  assert.equal(r.status, 200);
  const [img] = lastRequest.body.messages[0].content;
  assert.deepEqual(img, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'iVBORw0KGgo=' } });
  assert.equal(lastRequest.body.model, 'claude-sonnet-5-5');
}));

test('rejects bad requests', () => withKey(async () => {
  assert.equal((await post({})).status, 400);
  assert.equal((await post({ prompt: 'x', images: ['https://example.com/a.png'] })).status, 400);
  const r = await fetch(appURL + '/api/sample', { method: 'POST', body: 'not json' });
  assert.equal(r.status, 400);
}));

test('passes on rate limits so the app can say "try again"', () => withKey(async () => {
  fakeReply = () => ({ status: 429, json: { error: { message: 'Rate limited' } } });
  const r = await post({ prompt: 'hi' });
  assert.equal(r.status, 429);
  assert.equal((await r.json()).error, 'Rate limited');
}));

test('extractJSON handles fences, extra text and nested braces', () => {
  assert.deepEqual(extractJSON('{"a":1}'), { a: 1 });
  assert.deepEqual(extractJSON('Sure!\n```json\n{"a":{"b":"}"}}\n```'), { a: { b: '}' } });
  assert.deepEqual(extractJSON('Result: [1,2,3] done'), [1, 2, 3]);
  assert.throws(() => extractJSON('no json here'));
});
