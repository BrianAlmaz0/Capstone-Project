import test from 'node:test';
import assert from 'node:assert/strict';
import requireModerator, {
  moderatorEmails,
  isModerator,
  moderationEnabled,
} from '../middleware/requireModerator.js';

const original = process.env.MODERATOR_EMAILS;
test.afterEach(() => {
  if (original === undefined) delete process.env.MODERATOR_EMAILS;
  else process.env.MODERATOR_EMAILS = original;
});

function fakeRes() {
  return {
    code: 200,
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('moderatorEmails trims, lowercases and skips empty entries', () => {
  process.env.MODERATOR_EMAILS = ' A@x.edu ,, b@X.edu,  ,';
  assert.deepEqual([...moderatorEmails()].sort(), ['a@x.edu', 'b@x.edu']);
});

test('moderatorEmails is empty when the env var is unset or blank', () => {
  delete process.env.MODERATOR_EMAILS;
  assert.equal(moderatorEmails().size, 0);
  process.env.MODERATOR_EMAILS = '  ';
  assert.equal(moderatorEmails().size, 0);
});

test('moderatorEmails reads the env on every call', () => {
  process.env.MODERATOR_EMAILS = 'a@x.edu';
  assert.equal(moderatorEmails().has('a@x.edu'), true);
  process.env.MODERATOR_EMAILS = 'b@x.edu';
  assert.equal(moderatorEmails().has('a@x.edu'), false);
});

test('isModerator matches the user email ignoring case', () => {
  process.env.MODERATOR_EMAILS = 'mod@x.edu';
  assert.equal(isModerator({ user: { email: 'MOD@x.edu' } }), true);
  assert.equal(isModerator({ user: { email: 'other@x.edu' } }), false);
});

test('isModerator is false without a user or email', () => {
  process.env.MODERATOR_EMAILS = 'mod@x.edu';
  assert.equal(isModerator({}), false);
  assert.equal(isModerator({ user: {} }), false);
  delete process.env.MODERATOR_EMAILS;
  assert.equal(isModerator({ user: { email: 'mod@x.edu' } }), false);
});

test('moderationEnabled needs at least one moderator', () => {
  delete process.env.MODERATOR_EMAILS;
  assert.equal(moderationEnabled(), false);
  process.env.MODERATOR_EMAILS = ' , ';
  assert.equal(moderationEnabled(), false);
  process.env.MODERATOR_EMAILS = 'mod@x.edu';
  assert.equal(moderationEnabled(), true);
});

test('requireModerator answers 403 for non-moderators and calls next for moderators', () => {
  process.env.MODERATOR_EMAILS = 'mod@x.edu';
  const res = fakeRes();
  let called = false;
  requireModerator({ user: { email: 'student@x.edu' } }, res, () => { called = true; });
  assert.equal(res.code, 403);
  assert.deepEqual(res.body, { error: 'Moderator access required.' });
  assert.equal(called, false);

  const res2 = fakeRes();
  requireModerator({ user: { email: 'mod@x.edu' } }, res2, () => { called = true; });
  assert.equal(called, true);
  assert.equal(res2.code, 200);
});
