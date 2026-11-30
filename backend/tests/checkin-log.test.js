import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { ObjectId } from 'mongodb';
import { checkinUpdate } from '../services/checkins.js';
import { newYorkParts } from '../services/new-york-time.js';
import { engine } from '../routes/availability.js';
import checkinsRouter from '../routes/checkins.js';
import { anonymizeUserData } from '../services/account-data.js';

// A Sunday at noon in New York, so a room free for a while is easy to find
const NOW = new Date('2026-10-18T16:00:00Z');

function freeRoomId() {
  const parts = newYorkParts(NOW);
  const time = `${parts.hour}:${parts.minute}`;
  const rooms = engine.findAvailableRooms({ date: `${parts.year}-${parts.month}-${parts.day}`, time });
  assert.ok(rooms.length > 0, 'the dataset has no free room on Sunday noon');
  return rooms[0].roomId;
}

// Stand-in collections. The stub cannot run an update pipeline, so `existing` says what the
// database would have kept: the old logId on an extension, or undefined for a new stay.
function harness({ existing, failPut = null } = {}) {
  const writes = [];
  const record = (name, method) => async (...args) => {
    writes.push({ name, method, args });
  };
  const checkins = {
    async findOneAndUpdate(filter, update, options) {
      const args = [filter, update, options];
      writes.push({ name: 'checkins', method: 'findOneAndUpdate', args });
      if (failPut) throw failPut;
      if (!Array.isArray(update)) return existing ?? null;
      return { roomId: 'r', logId: existing?.logId ?? update[0].$set.logId.$cond[2] };
    },
  };
  const checkinLog = { updateOne: record('checkinLog', 'updateOne') };
  const collections = { checkins, checkinLog };
  const router = checkinsRouter({ collection: (name) => collections[name] });
  async function call(method, body = {}) {
    const layer = router.stack.find(
      (item) => item.route?.path === '/mine' && item.route.methods[method],
    );
    const res = {
      statusCode: 200,
      body: null,
      status(value) { this.statusCode = value; return this; },
      json(value) { this.body = value; return this; },
      end() {},
    };
    const req = { body, user: { userId: 'alice' } };
    await layer.route.stack.at(-1).handle(req, res, (error) => { throw error; });
    return res;
  }
  return { call, writes, logWrites: () => writes.filter((write) => write.name === 'checkinLog') };
}

async function atNow(run) {
  mock.timers.enable({ apis: ['Date'], now: NOW });
  try { return await run(); } finally { mock.timers.reset(); }
}

test('checkinUpdate keeps the log id only for a live stay in the same room with a log id', () => {
  const newId = new ObjectId();
  const endsAt = new Date(NOW.getTime() + 60000);
  const [stage] = checkinUpdate('room', NOW, endsAt, newId);
  const [condition, kept, fresh] = stage.$set.logId.$cond;
  assert.deepEqual(condition.$and, [
    { $eq: ['$roomId', { $literal: 'room' }] },
    { $gt: ['$endsAt', NOW] },
    { $ne: [{ $ifNull: ['$logId', null] }, null] },
  ]);
  assert.equal(kept, '$logId');
  assert.equal(fresh, newId);
  assert.equal(stage.$set.startedAt, NOW);
  assert.equal(stage.$set.endsAt, endsAt);
});

test('a first check-in upserts one log row that carries the stay as $setOnInsert', () =>
  atNow(async () => {
    const { call, logWrites } = harness();
    const roomId = freeRoomId();
    const response = await call('put', { roomId, durationMinutes: 30 });
    assert.equal(response.statusCode, 200);
    const [write, ...others] = logWrites();
    assert.equal(others.length, 0);
    assert.equal(write.method, 'updateOne');
    const [filter, update, options] = write.args;
    assert.ok(filter._id instanceof ObjectId);
    assert.deepEqual(update, {
      $set: { endsAt: new Date(NOW.getTime() + 30 * 60000) },
      $setOnInsert: { userId: 'alice', roomId, startedAt: NOW, leftEarlyAt: null },
    });
    assert.deepEqual(options, { upsert: true });
  }));

test('extending a live stay upserts its own row and never sets startedAt', () =>
  atNow(async () => {
    const logId = new ObjectId();
    const { call, logWrites } = harness({ existing: { logId } });
    await call('put', { roomId: freeRoomId(), durationMinutes: 45 });
    const [write, ...others] = logWrites();
    assert.equal(others.length, 0);
    const [filter, update, options] = write.args;
    assert.deepEqual(filter, { _id: logId });
    assert.deepEqual(update.$set, { endsAt: new Date(NOW.getTime() + 45 * 60000) });
    assert.equal(options.upsert, true);
  }));

test('each stay the database starts as new gets its own log row', () => atNow(async () => {
  // Expired, other-room and log-less stays all get the pipeline's new id
  const { call, logWrites } = harness();
  const roomId = freeRoomId();
  await call('put', { roomId, durationMinutes: 30 });
  await call('put', { roomId, durationMinutes: 30 });
  const [first, second] = logWrites();
  assert.notDeepEqual(first.args[0]._id, second.args[0]._id);
}));

test('leaving a live stay marks its log row as left early', () => atNow(async () => {
  const logId = new ObjectId();
  const { call, writes, logWrites } = harness({ existing: { logId } });
  assert.equal((await call('delete')).statusCode, 204);
  const [filter, update, options] = writes[0].args;
  assert.deepEqual(filter, { _id: 'alice', endsAt: { $gt: NOW } });
  assert.deepEqual(update, { $set: { endsAt: NOW } });
  assert.equal(options.returnDocument, 'before');
  assert.deepEqual(logWrites().map((write) => write.args), [
    [{ _id: logId }, { $set: { endsAt: NOW, leftEarlyAt: NOW } }],
  ]);
}));

test('leaving with no live stay writes nothing to the log', () => atNow(async () => {
  const { call, logWrites } = harness();
  assert.equal((await call('delete')).statusCode, 204);
  assert.equal(logWrites().length, 0);
}));

test('refused check-ins insert no log row', () => atNow(async () => {
  const duplicate = Object.assign(new Error('duplicate key'), { code: 11000 });
  const { call, writes, logWrites } = harness({ failPut: duplicate });
  const response = await call('put', { roomId: freeRoomId(), durationMinutes: 30 });
  assert.equal(response.statusCode, 409);
  assert.equal(response.body.code, 'ALREADY_CHECKED_IN');
  // The refusal came from the pipeline update, after which no log write may follow
  assert.ok(Array.isArray(writes[0].args[1]));
  const unknown = await call('put', { roomId: 'not-a-room', durationMinutes: 1 });
  assert.equal(unknown.statusCode, 400);
  assert.equal(logWrites().length, 0);
}));

test('anonymizeUserData re-keys the check-in log to the anonymous id', async () => {
  const calls = [];
  const db = { collection: (name) => ({
    findOne: async () => null,
    updateMany: async (...args) => { calls.push({ name, args }); },
  }) };
  await anonymizeUserData(db, 'alice', 'deleted-1');
  const log = calls.filter((call) => call.name === 'checkinLog');
  assert.deepEqual(log.map((call) => call.args), [
    [{ userId: 'alice' }, { $set: { userId: 'deleted-1' } }],
  ]);
});

// Stand-in database for anonymizeUserData with one stored check-in
function moveHarness(checkin) {
  const logUpdates = [];
  const db = { collection: (name) => ({
    findOne: async () => (name === 'checkins' ? checkin : null),
    updateMany: async () => {},
    replaceOne: async () => {},
    deleteOne: async () => {},
    updateOne: async (...args) => { if (name === 'checkinLog') logUpdates.push(args); },
  }) };
  return { db, logUpdates };
}

test('anonymizing a live check-in ends its log row now', async () => {
  const logId = new ObjectId();
  const endsAt = new Date(Date.now() + 3600000);
  const { db, logUpdates } = moveHarness({ _id: 'alice', roomId: 'r', endsAt, logId });
  const before = Date.now();
  await anonymizeUserData(db, 'alice', 'deleted-1');
  assert.equal(logUpdates.length, 1);
  const [filter, update] = logUpdates[0];
  assert.deepEqual(filter, { _id: logId });
  assert.ok(update.$set.endsAt >= before && update.$set.endsAt < endsAt);
  assert.equal(update.$set.leftEarlyAt, update.$set.endsAt);
});

test('anonymizing an already ended check-in leaves the log alone', async () => {
  const endsAt = new Date(Date.now() - 1000);
  const checkin = { _id: 'alice', roomId: 'r', endsAt, logId: new ObjectId() };
  const { db, logUpdates } = moveHarness(checkin);
  await anonymizeUserData(db, 'alice', 'deleted-1');
  assert.equal(logUpdates.length, 0);
});
