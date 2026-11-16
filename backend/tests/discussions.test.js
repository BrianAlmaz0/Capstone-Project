import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ObjectId } from 'mongodb';
import discussionsRouter, { validatePost, publicAuthorName } from '../routes/discussions.js';
import requireAuth from '../middleware/requireAuth.js';
import requireModerator from '../middleware/requireModerator.js';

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
test('moderation routes run requireAuth then requireModerator before the handler', () => {
  const router = discussionsRouter({ collection: () => ({}) });
  for (const [path, method] of [['/moderation', 'get'], ['/moderation/:reportId', 'patch']]) {
    const handlers = router.stack
      .find(item => item.route?.path === path && item.route.methods[method])
      .route.stack.map(layer => layer.handle);
    assert.equal(handlers[0], requireAuth);
    assert.equal(handlers[1], requireModerator);
    assert.equal(handlers.length, 3);
  }
});
test('report review is restricted to configured moderators', async () => {
  const original = process.env.MODERATOR_EMAILS;
  try {
    let accessed = false;
    const router = discussionsRouter({
      collection: () => ({
        aggregate: () => { accessed = true; return { toArray: async () => [] } },
      }),
    });
    // Router is built before the env is set: the check reads the env on each request
    process.env.MODERATOR_EMAILS = 'moderator@myhunter.cuny.edu';
    for (const [path, method] of [['/moderation', 'get'], ['/moderation/:reportId', 'patch']]) {
      const stack = router.stack
        .find(item => item.route?.path === path && item.route.methods[method]).route.stack;
      const gate = stack[1].handle;
      const res = {
        code: 200,
        status(code) { this.code = code; return this },
        json(body) { this.body = body },
      };
      let passed = false;
      gate({ user: { email: 'student@myhunter.cuny.edu' } }, res, () => { passed = true });
      assert.equal(res.code, 403);
      assert.deepEqual(res.body, { error: 'Moderator access required.' });
      assert.equal(passed, false);
      gate({ user: { email: 'Moderator@myhunter.cuny.edu' } }, res, () => { passed = true });
      assert.equal(passed, true);
    }
    const list = router.stack.find(item => item.route?.path === '/moderation').route.stack.at(-1);
    const res = { json(body) { this.body = body } };
    await list.handle({ user: { email: 'moderator@myhunter.cuny.edu' } }, res, e => { throw e });
    assert.equal(accessed, true); assert.deepEqual(res.body, { items: [] });
  } finally { if (original === undefined) delete process.env.MODERATOR_EMAILS; else process.env.MODERATOR_EMAILS = original; }
});

// Fake db: the posts collection records the pipeline and inserted document.
function makeRouter({ rows = [], user = { name: 'Maria Gonzalez' } } = {}) {
  const seen = { pipeline: null, inserted: null };
  const collections = {
    roomUpdates: {
      aggregate: pipeline => {
        seen.pipeline = pipeline;
        return { toArray: async () => rows };
      },
      insertOne: async doc => {
        seen.inserted = doc;
        return { insertedId: 'new-id' };
      },
    },
    users: { findOne: async () => user },
  };
  const router = discussionsRouter({ collection: name => collections[name] || {} });
  return { router, seen };
}
function findRoute(router, path, method) {
  return router.stack.find(item => item.route?.path === path && item.route.methods[method]);
}
function fakeRes() {
  return {
    code: 200,
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; return this; },
  };
}
const rethrow = error => { throw error; };

test('publicAuthorName shows first name and last initial only', () => {
  assert.equal(publicAuthorName('Maria Gonzalez'), 'Maria G.');
  assert.equal(publicAuthorName('  Maria   Gonzalez  '), 'Maria G.');
  assert.equal(publicAuthorName('Ana de la Cruz'), 'Ana C.');
  assert.equal(publicAuthorName('ana de la cruz'), 'ana C.');
  assert.equal(publicAuthorName('Maria'), 'Maria');
  assert.equal(publicAuthorName('  Maria '), 'Maria');
  for (const bad of ['', '   ', 42, {}]) {
    assert.equal(publicAuthorName(bad), 'Student');
  }
});

test('publicAuthorName shows "Deleted student" when the name was removed', () => {
  assert.equal(publicAuthorName(null), 'Deleted student');
  assert.equal(publicAuthorName(undefined), 'Deleted student');
  assert.equal(publicAuthorName('Maria Gonzalez'), 'Maria G.');
});

test('listing returns shortened author names, never full names', async () => {
  const rows = [
    { _id: 1, authorName: 'Maria Gonzalez', text: 'hi' },
    { _id: 2, authorName: 'Ana de la Cruz', text: 'yo' },
    { _id: 3, authorName: null, text: 'author deleted their account' },
  ];
  const { router } = makeRouter({ rows });
  const res = fakeRes();
  const req = { params: { roomId: 'room' }, query: {} };
  await findRoute(router, '/room/:roomId', 'get').route.stack[0].handle(req, res, rethrow);
  const names = res.body.items.map(i => i.authorName);
  assert.deepEqual(names, ['Maria G.', 'Ana C.', 'Deleted student']);
  assert.ok(!JSON.stringify(res.body).includes('Gonzalez'));
});

test('an expired or invalid token does not block the public list', () => {
  const { router } = makeRouter();
  // The first layer runs before every route, so it must never reject a bad token.
  const first = router.stack[0];
  const headers = [{ authorization: 'Bearer expired.or.invalid' }, { authorization: 'Bearer' }, {}];
  for (const header of headers) {
    const req = { headers: header };
    const res = fakeRes();
    let nextCalled = false;
    first.handle(req, res, () => { nextCalled = true; });
    assert.equal(nextCalled, true);
    assert.equal(res.body, undefined);
    assert.equal(req.user, undefined);
  }
});

test('moderation routes and writes still require a login', () => {
  const { router } = makeRouter();
  for (const [path, method] of [['/moderation', 'get'], ['/moderation/:reportId', 'patch']]) {
    assert.equal(findRoute(router, path, method).route.stack[0].handle, requireAuth);
  }
  assert.ok(router.stack.some(layer => layer.handle === requireAuth));
});

test('a padded roomId is trimmed when listing and when posting', async () => {
  const { router, seen } = makeRouter();
  const padded = '  baker-btb330 ';
  const list = findRoute(router, '/room/:roomId', 'get').route.stack[0];
  await list.handle({ params: { roomId: padded }, query: {} }, fakeRes(), rethrow);
  assert.equal(seen.pipeline[0].$match.roomId, 'baker-btb330');

  const post = findRoute(router, '/room/:roomId', 'post').route.stack.at(-1);
  const req = {
    params: { roomId: padded },
    user: { userId: 'a'.repeat(24) },
    body: { category: 'general', text: 'Hello' },
  };
  const res = fakeRes();
  await post.handle(req, res, rethrow);
  assert.equal(res.code, 201);
  assert.equal(seen.inserted.roomId, 'baker-btb330');
});

async function resolveReport(matchedCount, post = undefined) {
  const calls = [];
  const report = matchedCount ? { _id: 'r', postId: 'p' } : null;
  const collections = {
    roomUpdateReports: {
      findOne: async () => report,
      updateOne: async (...args) => { calls.push(args); return { matchedCount }; },
    },
    roomUpdates: { findOne: async () => post ?? null },
  };
  const router = discussionsRouter({ collection: name => collections[name] });
  const res = { ...fakeRes(), end() { this.ended = true; } };
  const req = {
    params: { reportId: 'a'.repeat(24) },
    user: { userId: 'mod-1', email: 'mod@myhunter.cuny.edu' },
  };
  const route = findRoute(router, '/moderation/:reportId', 'patch').route;
  await route.stack.at(-1).handle(req, res, rethrow);
  return { res, calls };
}

test('resolving a missing or already resolved report answers 404', async () => {
  const { res, calls } = await resolveReport(0);
  assert.equal(res.code, 404);
  assert.deepEqual(res.body, { error: 'Report not found or already resolved.' });
  assert.equal(calls.length, 0);
});

test('a report resolved by a racing request answers 404', async () => {
  const collections = {
    roomUpdateReports: {
      findOne: async () => ({ _id: 'r', postId: 'p' }),
      updateOne: async () => ({ matchedCount: 0 }),
    },
    roomUpdates: { findOne: async () => null },
  };
  const router = discussionsRouter({ collection: name => collections[name] });
  const res = fakeRes();
  const req = {
    params: { reportId: 'a'.repeat(24) },
    user: { userId: 'mod-1', email: 'mod@myhunter.cuny.edu' },
  };
  await findRoute(router, '/moderation/:reportId', 'patch').route.stack.at(-1)
    .handle(req, res, rethrow);
  assert.equal(res.code, 404);
});

test('resolving a report records who resolved it', async () => {
  const { res, calls } = await resolveReport(1);
  assert.equal(res.ended, true);
  assert.equal(calls[0][0].resolvedAt, null);
  assert.equal(calls[0][1].$set.resolvedBy, 'mod-1');
  assert.ok(calls[0][1].$set.resolvedAt instanceof Date);
});

test('outcome is removed only when someone other than the author deleted the post', async () => {
  const cases = [
    [{ authorId: 'a', deletedAt: new Date(), deletedBy: 'mod-2' }, 'removed'],
    [{ authorId: 'a', deletedAt: null, deletedBy: null }, 'dismissed'],
    [{ authorId: 'a', deletedAt: new Date(), deletedBy: 'a' }, 'dismissed'],
    [{ authorId: 'a', deletedAt: new Date() }, 'dismissed'],
    [null, 'dismissed'],
  ];
  for (const [post, outcome] of cases) {
    const { calls } = await resolveReport(1, post);
    assert.equal(calls[0][1].$set.outcome, outcome);
  }
});

test('deleting a post records who deleted it', async () => {
  const original = process.env.MODERATOR_EMAILS;
  process.env.MODERATOR_EMAILS = 'mod@myhunter.cuny.edu';
  try {
    const updates = [];
    const collection = { updateOne: async (...args) => updates.push(args) };
    const router = discussionsRouter({ collection: () => collection });
    const handler = findRoute(router, '/post/:postId', 'delete').route.stack.at(-1);
    const post = { _id: new ObjectId(), authorId: 'owner' };
    const asUser = { userId: 'owner', email: 'owner@myhunter.cuny.edu' };
    const asMod = { userId: 'mod-1', email: 'mod@myhunter.cuny.edu' };
    for (const [user, deletedBy] of [[asUser, 'owner'], [asMod, 'mod-1']]) {
      const res = { ...fakeRes(), end() {} };
      await handler.handle({ post, user }, res, rethrow);
      const [filter, update] = updates.at(-1);
      assert.deepEqual(filter, { _id: post._id, deletedAt: null });
      assert.equal(update.$set.deletedBy, deletedBy);
      assert.ok(update.$set.deletedAt instanceof Date);
    }
  } finally {
    if (original === undefined) delete process.env.MODERATOR_EMAILS;
    else process.env.MODERATOR_EMAILS = original;
  }
});

function runThroughRouter(router, method, url) {
  return new Promise((resolve, reject) => {
    const res = { ...fakeRes(), end() { resolve({ res }); } };
    res.json = body => { res.body = body; resolve({ res }); return res; };
    const req = { method, url, headers: {}, query: {} };
    router.handle(req, res, error => (error ? reject(error) : resolve({ fellThrough: true, res })));
  });
}

test('unknown paths fall through to the app instead of answering 401', async () => {
  const { router } = makeRouter();
  for (const [method, url] of [['GET', '/anything'], ['DELETE', '/nope']]) {
    const result = await runThroughRouter(router, method, url);
    assert.equal(result.fellThrough, true);
    assert.equal(result.res.code, 200);
  }
});

test('a write route without a login is still 401', async () => {
  const { router } = makeRouter();
  const likeUrl = `/post/${'a'.repeat(24)}/like`;
  for (const [method, url] of [['POST', '/room/baker-btb330'], ['PUT', likeUrl]]) {
    const result = await runThroughRouter(router, method, url);
    assert.equal(result.res.code, 401);
  }
});

test('editing without relevantUntil keeps it; null clears it', async () => {
  const updates = [];
  const post = { _id: new ObjectId(), authorId: 'owner' };
  const collection = { updateOne: async (...args) => updates.push(args) };
  const router = discussionsRouter({ collection: () => collection });
  const handler = findRoute(router, '/post/:postId', 'patch').route.stack.at(-1);
  async function edit(body) {
    const res = { ...fakeRes(), end() {} };
    await handler.handle({ post, user: { userId: 'owner' }, body }, res, rethrow);
    return updates.at(-1)[1].$set;
  }
  const kept = await edit({ category: 'general', text: 'Same time' });
  assert.equal('relevantUntil' in kept, false);
  const cleared = await edit({ category: 'general', text: 'No end', relevantUntil: null });
  assert.equal(cleared.relevantUntil, null);
});
