import { test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

process.env.JWT_SECRET = 'test-secret';

const { default: rejectDeletedAccounts } = await import('../middleware/rejectDeletedAccounts.js');

const LIVE_ID = '64b7f0c2a1b2c3d4e5f60718';
const DELETED_ID = '64b7f0c2a1b2c3d4e5f60719';

const token = (userId) => jwt.sign({ userId, email: 'a@myhunter.cuny.edu' }, 'test-secret', { expiresIn: '1h' });

// A users collection that only knows LIVE_ID, and counts how often it is asked
function usersStub() {
  const stub = {
    lookups: 0,
    async findOne(filter) {
      stub.lookups += 1;
      return filter._id.toString() === LIVE_ID ? { status: 'active' } : null;
    },
  };
  return stub;
}

async function run(users, method, authorization) {
  const req = { method, headers: authorization ? { authorization } : {} };
  const result = { status: null, body: null, nextCalled: false };
  const res = {
    status(code) { result.status = code; return this; },
    json(body) { result.body = body; },
  };
  await rejectDeletedAccounts(users)(req, res, () => { result.nextCalled = true; });
  return result;
}

test('a write from a deleted account is refused with AUTH_REQUIRED', async () => {
  const result = await run(usersStub(), 'PUT', `Bearer ${token(DELETED_ID)}`);
  assert.equal(result.status, 401);
  assert.equal(result.body.code, 'AUTH_REQUIRED');
  assert.equal(result.nextCalled, false);
});

test('a write from an existing account goes through', async () => {
  const result = await run(usersStub(), 'POST', `Bearer ${token(LIVE_ID)}`);
  assert.equal(result.nextCalled, true);
  assert.equal(result.status, null);
});

test('a write from a suspended account is refused immediately', async () => {
  const users = usersStub();
  users.findOne = async () => ({ status: 'suspended' });
  const result = await run(users, 'POST', `Bearer ${token(LIVE_ID)}`);
  assert.equal(result.status, 401);
  assert.equal(result.body.code, 'AUTH_REQUIRED');
});

test('a token whose id is not an ObjectId is refused', async () => {
  const result = await run(usersStub(), 'DELETE', `Bearer ${token('not-an-id')}`);
  assert.equal(result.status, 401);
});

test('requests without a valid token skip the database', async () => {
  const users = usersStub();
  for (const [method, header] of [
    ['POST', undefined],
    ['POST', 'Bearer not-a-token'],
  ]) {
    const result = await run(users, method, header);
    assert.equal(result.nextCalled, true);
  }
  assert.equal(users.lookups, 0);
});

test('reads from a deleted account are refused so removal is immediate', async () => {
  const result = await run(usersStub(), 'GET', `Bearer ${token(DELETED_ID)}`);
  assert.equal(result.status, 401);
  assert.equal(result.body.code, 'AUTH_REQUIRED');
});
