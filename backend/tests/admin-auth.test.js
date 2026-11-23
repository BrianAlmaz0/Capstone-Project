import { test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import requireAdmin from '../middleware/requireAdmin.js';

process.env.JWT_SECRET = 'admin-test-secret';
const USER_ID = '64b7f0c2a1b2c3d4e5f60718';
const token = jwt.sign({ userId: USER_ID, email: 'admin@myhunter.cuny.edu' }, process.env.JWT_SECRET);

async function run(account, authorization = `Bearer ${token}`) {
  const users = { findOne: async () => account };
  const req = { headers: authorization ? { authorization } : {} };
  const result = { code: null, body: null, next: false };
  const res = { status(code) { result.code = code; return this; }, json(body) { result.body = body; } };
  await requireAdmin(users)(req, res, () => { result.next = true; });
  return { ...result, req };
}

test('requireAdmin accepts an active database-backed administrator', async () => {
  const result = await run({ name: 'Ada Admin', role: 'admin', status: 'active' });
  assert.equal(result.next, true);
  assert.equal(result.req.user.role, 'admin');
  assert.equal(result.req.user.userId, USER_ID);
});

test('requireAdmin refuses students without logging them out', async () => {
  const result = await run({ role: 'student', status: 'active' });
  assert.equal(result.code, 403);
  assert.equal(result.body.error, 'Administrator access required.');
});

test('requireAdmin immediately refuses suspended or missing accounts', async () => {
  for (const account of [{ role: 'admin', status: 'suspended' }, null]) {
    const result = await run(account);
    assert.equal(result.code, 401);
    assert.equal(result.body.code, 'AUTH_REQUIRED');
  }
});

test('requireAdmin refuses a missing token', async () => {
  const result = await run({ role: 'admin', status: 'active' }, null);
  assert.equal(result.code, 401);
  assert.equal(result.body.code, 'AUTH_REQUIRED');
});
