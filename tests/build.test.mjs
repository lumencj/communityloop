import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from '../scripts/build.mjs';

test('build produces a complete, self-contained index.html', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'cl-build-'));
  try {
    const html = await readFile(await build({ outDir: dir, quiet: true }), 'utf8');
    assert.ok(html.startsWith('<!DOCTYPE html>'), 'starts with a doctype');
    assert.ok(!html.includes('__ICON__'), 'icon placeholder replaced');
    assert.ok(!html.includes('__DEMO__'), 'demo placeholder replaced');
    assert.match(html, /src="data:image\/png;base64,[A-Za-z0-9+/=]{100,}"/, 'icon embedded as a data URI');
    assert.ok(html.includes('CommunityLoop local runtime'), 'local runtime injected');
    assert.ok(html.indexOf('CommunityLoop local runtime') < html.indexOf('</head>'), 'runtime loads before the app script');

    const demo = JSON.parse(await readFile(new URL('../src/demo.json', import.meta.url), 'utf8'));
    const m = html.match(/const DEMO_RAW=(\[.*?\]);\n/s);
    assert.ok(m, 'sample flyers embedded');
    assert.deepEqual(JSON.parse(m[1]), demo, 'embedded sample flyers match src/demo.json');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('sample flyers have the fields the board needs', async () => {
  const demo = JSON.parse(await readFile(new URL('../src/demo.json', import.meta.url), 'utf8'));
  assert.ok(demo.length >= 1);
  const ids = new Set();
  for (const f of demo) {
    for (const k of ['id', 'title', 'cat', 'comm', 'place', 'org']) assert.ok(f[k], `${f.id || '?'} has ${k}`);
    assert.ok(f.date || Number.isFinite(f.d), `${f.id} has a date`);
    if (f.date) assert.match(f.date, /^\d{4}-\d{2}-\d{2}$/, `${f.id} date is YYYY-MM-DD`);
    assert.ok(!ids.has(f.id), `${f.id} is unique`); ids.add(f.id);
  }
});
