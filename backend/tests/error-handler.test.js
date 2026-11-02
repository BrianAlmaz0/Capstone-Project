import { test } from 'node:test';
import assert from 'node:assert/strict';
import errorHandler from '../middleware/errorHandler.js';

const req = { method: 'POST', path: '/api/plans' };

function makeRes(headersSent = false) {
  return {
    headersSent,
    code: null,
    body: null,
    status(code) {
      this.code = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

// Runs the handler with console.error silenced so test output stays clean
function run(err, res) {
  const originalError = console.error;
  const logged = [];
  console.error = (...args) => logged.push(args);
  let forwarded = null;
  try {
    errorHandler(err, req, res, (e) => {
      forwarded = e;
    });
  } finally {
    console.error = originalError;
  }
  return { logged, forwarded };
}

test('malformed JSON gets a 400 with a JSON error', () => {
  const res = makeRes();
  run({ type: 'entity.parse.failed', status: 400, message: 'Unexpected token' }, res);
  assert.equal(res.code, 400);
  assert.deepEqual(res.body, { error: 'The request body must be valid JSON.' });
});

test('an oversized body gets a 413', () => {
  const res = makeRes();
  run({ type: 'entity.too.large', status: 413 }, res);
  assert.equal(res.code, 413);
  assert.deepEqual(res.body, { error: 'The request body is too large.' });
});

test('other errors get a generic 500 and the details are only logged', () => {
  const res = makeRes();
  const err = new Error('connection to db.internal:27017 refused');
  const { logged } = run(err, res);
  assert.equal(res.code, 500);
  assert.deepEqual(res.body, { error: 'Something went wrong. Please try again.' });
  const sent = JSON.stringify(res.body);
  assert.ok(!sent.includes('db.internal'));
  assert.ok(!sent.includes('at '));
  assert.equal(logged.length, 1);
  assert.ok(logged[0].includes(err));
});

test('if the response has already started, the error is passed on', () => {
  const res = makeRes(true);
  const err = new Error('late failure');
  const { forwarded } = run(err, res);
  assert.equal(forwarded, err);
  assert.equal(res.code, null);
});
