import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import { publicReadLimiter } from '../middleware/rateLimit.js';
import { cleanRoomId } from '../utils.js';

// The limiter's counts are shared, so each test uses its own tiny app and request budget.
async function listen(app) {
  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, resolve));
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}

test('non-GET requests are skipped by the public read limiter', async () => {
  const app = express();
  app.use(publicReadLimiter);
  app.post('/ping', (_req, res) => res.json({ ok: true }));
  const { server, base } = await listen(app);
  try {
    const res = await fetch(`${base}/ping`, { method: 'POST' });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('ratelimit'), null);
  } finally {
    server.close();
  }
});

test('a GET over the limit gets 429 with the JSON message', async () => {
  const app = express();
  app.use(publicReadLimiter);
  app.get('/ping', (_req, res) => res.json({ ok: true }));
  const { server, base } = await listen(app);
  try {
    let last;
    for (let i = 0; i < 1001; i += 1) {
      last = await fetch(`${base}/ping`);
      await last.arrayBuffer();
    }
    assert.equal(last.status, 429);
    const retry = await fetch(`${base}/ping`);
    assert.deepEqual(await retry.json(), {
      error: 'Too many requests. Please wait a minute and try again.',
    });
  } finally {
    server.close();
  }
});

test('cleanRoomId returns a trimmed non-empty string, otherwise null', () => {
  for (const value of [undefined, null, 5, {}, '', '  ']) {
    assert.equal(cleanRoomId(value), null);
  }
  assert.equal(cleanRoomId('  W503 '), 'W503');
});
