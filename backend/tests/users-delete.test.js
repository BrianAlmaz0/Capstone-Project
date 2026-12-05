import { test } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { ObjectId } from 'mongodb';
import usersRouter from '../routes/users.js';
import { findOrphanIds } from '../services/account-data.js';

const userId = new ObjectId();
const id = userId.toString();
const ANONYMOUS_ID_FORMAT = /^deleted-[0-9a-f]{16}$/;

// Stand-in database. `state` outlives one request, so a retry sees what the first one left.
// Every write is recorded as { name, method, args }, in call order.
function setup({ user = {}, checkin = null, failOn = null } = {}) {
  const calls = [];
  const state = {
    user: { _id: userId, passwordHash: bcrypt.hashSync('right-password', 4), ...user },
    checkin,
  };
  const db = {
    collection(name) {
      const record = (method) => async (...args) => {
        if (failOn === `${name}.${method}`) throw new Error('database down');
        calls.push({ name, method, args });
        if (name === 'users' && method === 'updateOne') Object.assign(state.user, args[1].$set);
        return {};
      };
      return {
        findOne: async () => (name === 'users' ? { ...state.user } : state.checkin),
        updateOne: record('updateOne'),
        updateMany: record('updateMany'),
        replaceOne: record('replaceOne'),
        deleteOne: record('deleteOne'),
        deleteMany: record('deleteMany'),
      };
    },
  };
  const layer = usersRouter(db).stack.find(
    (item) => item.route?.path === '/me' && item.route.methods.delete,
  );
  return { calls, state, handler: layer.route.stack.at(-1).handle };
}

async function deleteAccount(handler, body) {
  const req = { user: { userId: id }, body };
  const res = {
    code: 200,
    status(code) { this.code = code; return this; },
    json(data) { this.body = data; },
    end() {},
  };
  await handler(req, res, (error) => { throw error; });
  return res;
}

function callsOn(calls, name, method) {
  return calls.filter((call) => call.name === name && call.method === method);
}

async function deleteWithRightPassword(options) {
  const setupResult = setup(options);
  const res = await deleteAccount(setupResult.handler, { password: 'right-password' });
  assert.equal(res.code, 204);
  return { ...setupResult, anonymousId: setupResult.state.user.anonymousId };
}

test('the anonymous id is random, stored on the user, and the user is deleted last', async () => {
  const { calls, anonymousId } = await deleteWithRightPassword();
  assert.match(anonymousId, ANONYMOUS_ID_FORMAT);
  assert.equal(calls[0].name, 'users');
  assert.deepEqual(calls[0].args[1], { $set: { anonymousId } });
  assert.deepEqual(calls.at(-1), {
    name: 'users',
    method: 'deleteOne',
    args: [{ _id: userId }],
  });
  assert.equal(callsOn(calls, 'users', 'deleteOne').length, 1);
});

test('posts are anonymized, not deleted: author id replaced and name removed', async () => {
  const { calls, anonymousId } = await deleteWithRightPassword();
  assert.deepEqual(callsOn(calls, 'roomUpdates', 'updateMany')[0], {
    name: 'roomUpdates',
    method: 'updateMany',
    args: [{ authorId: id }, { $set: { authorId: anonymousId, authorName: null } }],
  });
  assert.equal(callsOn(calls, 'roomUpdates', 'deleteMany').length, 0);
});

test('a post an administrator deleted is re-keyed through deletedBy', async () => {
  const { calls, anonymousId } = await deleteWithRightPassword();
  assert.deepEqual(callsOn(calls, 'roomUpdates', 'updateMany').map((c) => c.args).at(-1),
    [{ deletedBy: id }, { $set: { deletedBy: anonymousId } }]);
});

test('likes, reports and resolvedBy are moved to the anonymous id, not deleted', async () => {
  const { calls, anonymousId } = await deleteWithRightPassword();
  const moveTo = { $set: { userId: anonymousId } };
  assert.deepEqual(callsOn(calls, 'roomUpdateLikes', 'updateMany').map((c) => c.args), [
    [{ userId: id }, moveTo],
  ]);
  assert.deepEqual(callsOn(calls, 'roomUpdateReports', 'updateMany').map((c) => c.args), [
    [{ userId: id }, moveTo],
    [{ resolvedBy: id }, { $set: { resolvedBy: anonymousId } }],
  ]);
  assert.equal(calls.filter((c) => c.method === 'deleteMany').length, 0);
});

test('upcoming plans are cancelled and re-keyed, past plans only re-keyed', async () => {
  const { calls, anonymousId } = await deleteWithRightPassword();
  const [cancel, rekey] = callsOn(calls, 'plannedSessions', 'updateMany').map((c) => c.args);

  // Only plans that are still ahead and not yet cancelled get cancelled
  const [filter, update] = cancel;
  assert.deepEqual(Object.keys(filter), ['userId', 'cancelledAt', 'endsAt']);
  assert.equal(filter.userId, id);
  assert.equal(filter.cancelledAt, null);
  assert.ok(filter.endsAt.$gt instanceof Date);
  assert.equal(update.$set.cancelledAt, filter.endsAt.$gt);

  // Every plan, past or not, moves to the anonymous id without touching cancelledAt
  assert.deepEqual(rekey, [{ userId: id }, { $set: { userId: anonymousId } }]);
  assert.equal(callsOn(calls, 'plannedSessions', 'deleteMany').length, 0);
});

test('a running check-in moves to the anonymous id, ends, and the original goes', async () => {
  const checkin = {
    _id: id,
    roomId: 'room',
    startedAt: new Date(Date.now() - 60000),
    endsAt: new Date(Date.now() + 3600000),
  };
  const before = Date.now();
  const { calls, anonymousId } = await deleteWithRightPassword({ checkin });
  const [replace] = callsOn(calls, 'checkins', 'replaceOne');
  const [filter, copy, options] = replace.args;
  assert.deepEqual(filter, { _id: anonymousId });
  assert.deepEqual(options, { upsert: true });
  assert.equal(copy._id, anonymousId);
  assert.equal(copy.roomId, 'room');
  assert.deepEqual(copy.startedAt, checkin.startedAt);
  assert.ok(copy.endsAt.getTime() >= before && copy.endsAt.getTime() <= Date.now());
  assert.deepEqual(callsOn(calls, 'checkins', 'deleteOne').map((c) => c.args), [[{ _id: id }]]);
  assert.ok(calls.indexOf(replace) < calls.indexOf(callsOn(calls, 'checkins', 'deleteOne')[0]));
});

test('a check-in that already ended keeps its end time', async () => {
  const endsAt = new Date(Date.now() - 3600000);
  const checkin = { _id: id, roomId: 'room', startedAt: new Date(endsAt - 60000), endsAt };
  const { calls } = await deleteWithRightPassword({ checkin });
  const [, copy] = callsOn(calls, 'checkins', 'replaceOne')[0].args;
  assert.deepEqual(copy.endsAt, endsAt);
});

test('without a check-in nothing is written to checkins', async () => {
  const { calls } = await deleteWithRightPassword();
  assert.equal(calls.filter((call) => call.name === 'checkins').length, 0);
});

test('a retry after a failure reuses the stored anonymous id', async () => {
  const { handler, calls, state } = setup({ failOn: 'plannedSessions.updateMany' });
  await assert.rejects(deleteAccount(handler, { password: 'right-password' }));
  const firstId = state.user.anonymousId;
  assert.match(firstId, ANONYMOUS_ID_FORMAT);
  assert.equal(callsOn(calls, 'users', 'deleteOne').length, 0);

  const retry = setup({ user: { anonymousId: firstId } });
  await deleteAccount(retry.handler, { password: 'right-password' });
  assert.equal(callsOn(retry.calls, 'users', 'updateOne').length, 0);
  const [posts] = callsOn(retry.calls, 'roomUpdates', 'updateMany');
  assert.equal(posts.args[1].$set.authorId, firstId);
});

test('wrong password returns 401 and changes nothing', async () => {
  const { calls, handler } = setup();
  const res = await deleteAccount(handler, { password: 'wrong-password' });
  assert.equal(res.code, 401);
  assert.equal(calls.length, 0);
});

test('missing password returns 400 and changes nothing', async () => {
  const { calls, handler } = setup();
  const res = await deleteAccount(handler, {});
  assert.equal(res.code, 400);
  assert.equal(calls.length, 0);
});

test('findOrphanIds keeps only ids with no user that are not anonymized yet', () => {
  const referenced = ['b', 'a', 'a', 'alive', 'deleted-0123456789abcdef', null, undefined, 7];
  assert.deepEqual(findOrphanIds(referenced, ['alive']), ['a', 'b']);
});
