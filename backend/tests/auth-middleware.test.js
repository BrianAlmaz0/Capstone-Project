import { test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

process.env.JWT_SECRET = 'test-secret';

const { default: requireAuth } = await import('../middleware/requireAuth.js');
const { default: optionalAuth } = await import('../middleware/optionalAuth.js');
const { createToken, TOKEN_LIFETIME } = await import('../routes/auth.js');

const payload = { userId: 'user-1', email: 'a@myhunter.cuny.edu' };

function sign(options = {}, secret = process.env.JWT_SECRET) {
  return jwt.sign(payload, secret, { algorithm: 'HS256', expiresIn: '1h', ...options });
}

// Runs a middleware with a stub request and response. Reports what it did.
function run(middleware, authorization) {
  const req = { headers: authorization === undefined ? {} : { authorization } };
  const result = { req, status: null, body: null, nextCalled: false };
  const res = {
    status(code) {
      result.status = code;
      return this;
    },
    json(body) {
      result.body = body;
    },
  };
  middleware(req, res, () => {
    result.nextCalled = true;
  });
  return result;
}

const expired = () => sign({ expiresIn: -10 });
const unsigned = () => jwt.sign(payload, '', { algorithm: 'none' });
const wrongAlgorithm = () => sign({ algorithm: 'HS512' });

test('requireAuth accepts a valid token and sets req.user', () => {
  const result = run(requireAuth, `Bearer ${sign()}`);
  assert.equal(result.nextCalled, true);
  assert.equal(result.status, null);
  assert.deepEqual(result.req.user, payload);
});

test('requireAuth rejects a missing or malformed header with "Not logged in"', () => {
  for (const header of [undefined, '', 'Bearer', 'Bearer ', `Basic ${sign()}`, sign()]) {
    const result = run(requireAuth, header);
    assert.equal(result.status, 401);
    assert.deepEqual(result.body, { error: 'Not logged in', code: 'AUTH_REQUIRED' });
    assert.equal(result.nextCalled, false);
  }
});

test('requireAuth rejects bad, expired, wrongly signed and wrong-algorithm tokens', () => {
  const tokens = [
    'not-a-token',
    expired(),
    sign({}, 'another-secret'),
    unsigned(),
    wrongAlgorithm(),
  ];
  for (const token of tokens) {
    const result = run(requireAuth, `Bearer ${token}`);
    assert.equal(result.status, 401);
    assert.deepEqual(result.body, { error: 'Invalid or expired token', code: 'AUTH_REQUIRED' });
    assert.equal(result.nextCalled, false);
    assert.equal(result.req.user, undefined);
  }
});

test('optionalAuth sets req.user for a valid token', () => {
  const result = run(optionalAuth, `Bearer ${sign()}`);
  assert.equal(result.nextCalled, true);
  assert.equal(result.status, null);
  assert.deepEqual(result.req.user, payload);
});

test('optionalAuth continues without a user when the token is missing or bad', () => {
  const headers = [
    undefined,
    '',
    'Bearer',
    `Basic ${sign()}`,
    'Bearer not-a-token',
    `Bearer ${expired()}`,
    `Bearer ${sign({}, 'another-secret')}`,
    `Bearer ${unsigned()}`,
    `Bearer ${wrongAlgorithm()}`,
  ];
  for (const header of headers) {
    const result = run(optionalAuth, header);
    assert.equal(result.nextCalled, true);
    assert.equal(result.status, null);
    assert.equal(result.body, null);
    assert.equal(result.req.user, undefined);
  }
});

test('login tokens expire after 1 day', () => {
  assert.equal(TOKEN_LIFETIME, '1d');
  const token = createToken({ _id: 'user-1', email: payload.email });
  const { iat, exp } = jwt.decode(token);
  assert.equal(exp - iat, 24 * 60 * 60);
});
