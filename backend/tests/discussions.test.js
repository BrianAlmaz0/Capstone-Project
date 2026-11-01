import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ObjectId } from 'mongodb';
import discussionsRouter, { validatePost } from '../routes/discussions.js';

test('posts require a recognized category and 1–500 non-whitespace characters', () => {
  for (const body of [null, {}, { category: 'other', text: 'hello' }, { category: 'locked', text: ' ' }, { category: 'general', text: 'a'.repeat(501) }]) assert.throws(() => validatePost(body));
  assert.equal(validatePost({ category: 'locked', text: '  Door locked  ' }).text, 'Door locked');
});
test('optional end times must be valid and in the future', () => {
  const now = new Date('2026-11-01T12:00:00Z');
  for (const relevantUntil of ['bad', '2026-11-01T11:00:00Z', 123]) assert.throws(() => validatePost({ category: 'event', text: 'Meeting', relevantUntil }, now));
  assert.equal(validatePost({ category: 'general', text: 'Hello' }, now).relevantUntil, null);
  assert.equal(validatePost({ category: 'event', text: 'Meeting', relevantUntil: '2026-11-01T13:00:00Z' }, now).relevantUntil.toISOString(), '2026-11-01T13:00:00.000Z');
});

test('only an owner may edit or delete; likes are keyed by authenticated user', async () => {
  const writes = [];
  const collection = { updateOne: async (...args) => writes.push(args), deleteOne: async (...args) => writes.push(args) };
  const router = discussionsRouter({ collection: () => collection });
  const post = { _id: new ObjectId(), authorId: 'owner' };
  async function call(method, path, userId, body) {
    const layer = router.stack.find(item => item.route?.path === path && item.route.methods[method]);
    const res = { code: 200, status(code) { this.code = code; return this }, json(body) { this.body = body }, end() {} };
    await layer.route.stack.at(-1).handle({ post, user: { userId }, body }, res, error => { throw error });
    return res;
  }
  assert.equal((await call('patch', '/post/:postId', 'stranger', { category: 'general', text: 'Hijack' })).code, 403);
  assert.equal((await call('delete', '/post/:postId', 'stranger')).code, 403);
  assert.equal(writes.length, 0);
  assert.equal((await call('patch', '/post/:postId', 'owner', { category: 'general', text: 'Corrected' })).code, 204);
  assert.equal((await call('put', '/post/:postId/like', 'reader')).code, 204);
  assert.deepEqual(writes[1][0], { postId: post._id, userId: 'reader' });
  assert.equal(writes[1][2].upsert, true);
  await call('delete', '/post/:postId/like', 'reader');
  assert.deepEqual(writes[2][0], { postId: post._id, userId: 'reader' });
});
test('listing uses New York dates, paginates and never exposes identities or liker IDs', async () => {
  let pipeline;
  const router = discussionsRouter({ collection: () => ({ aggregate: p => { pipeline = p; return { toArray: async () => Array.from({ length: 21 }, (_, i) => ({ _id: i })) } } }) });
  const layer = router.stack.find(item => item.route?.path === '/room/:roomId' && item.route.methods.get);
  let result;
  await layer.route.stack[0].handle({ params: { roomId: 'room' }, query: { sort: 'likes', period: 'today', offset: '20' } }, { json: data => { result = data } }, error => { throw error });
  assert.equal(result.items.length, 20);
  assert.equal(result.hasMore, true);
  assert.equal(pipeline[0].$match.$expr.$eq[0].$dateToString.timezone, 'America/New_York');
  assert.deepEqual(pipeline.find(p => p.$sort).$sort, { likeCount: -1, createdAt: -1, _id: -1 });
  assert.equal(pipeline.find(p => p.$skip).$skip, 20);
  assert.equal(pipeline.at(-1).$project.authorId, undefined);
  assert.equal(pipeline.at(-1).$project.likes, undefined);
});
test('report review is restricted to configured moderators', async () => {
  const original = process.env.MODERATOR_EMAILS;
  process.env.MODERATOR_EMAILS = 'moderator@myhunter.cuny.edu';
  try {
    let accessed = false;
    const router = discussionsRouter({ collection: () => ({ aggregate: () => { accessed = true; return { toArray: async () => [] } } }) });
    const layer = router.stack.find(item => item.route?.path === '/moderation' && item.route.methods.get);
    const res = { code: 200, status(code) { this.code = code; return this }, json(body) { this.body = body } };
    await layer.route.stack.at(-1).handle({ user: { email: 'student@myhunter.cuny.edu' } }, res, e => { throw e });
    assert.equal(res.code, 403); assert.equal(accessed, false);
    await layer.route.stack.at(-1).handle({ user: { email: 'moderator@myhunter.cuny.edu' } }, res, e => { throw e });
    assert.equal(accessed, true); assert.deepEqual(res.body, { items: [] });
  } finally { if (original === undefined) delete process.env.MODERATOR_EMAILS; else process.env.MODERATOR_EMAILS = original; }
});
