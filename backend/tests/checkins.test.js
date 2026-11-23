import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { checkinWindow, validateDuration } from '../services/checkins.js';
import { engine } from '../routes/availability.js';
import checkinsRouter from '../routes/checkins.js';

test('New York date and time drive checks, not UTC or the search selection', () => {
  const fake = { getRoomSchedule(query) {
    assert.deepEqual(query, { roomId: 'room', date: '2026-10-13', time: '10:00' });
    return { isOccupied: false, classes: [{ state: 'upcoming', startTime: '11:00' }] };
  } };
  assert.equal(checkinWindow(fake, 'room', new Date('2026-10-13T14:00:00Z')).maxMinutes, 60);
  assert.equal(checkinWindow(fake, 'room', new Date('2026-10-13T14:00:01Z')).maxMinutes, 59);
});
test('occupied rooms cannot be checked into and free rooms cap at three hours', () => {
  assert.equal(checkinWindow({ getRoomSchedule: () => ({ isOccupied: true, classes: [] }) }, 'room').maxMinutes, 0);
  assert.equal(checkinWindow({ getRoomSchedule: () => ({ isOccupied: false, classes: [] }) }, 'room', new Date('2026-10-13T14:00:00Z')).maxMinutes, 180);
});
test('check-ins stop at 11 PM New York time, including winter time', () => {
  const fake = { getRoomSchedule: () => ({ isOccupied: false, classes: [] }) };
  assert.equal(checkinWindow(fake, 'room', new Date('2026-10-14T02:30:00Z')).maxMinutes, 30);
  assert.equal(checkinWindow(fake, 'room', new Date('2026-12-14T03:30:00Z')).maxMinutes, 30);
});
test('check-ins are closed before 7:00 AM and from 11:00 PM', () => {
  const fake = { getRoomSchedule: () => ({ isOccupied: false, classes: [] }) };
  for (const iso of ['2026-10-14T10:59:00Z', '2026-10-14T03:00:00Z']) {
    const window = checkinWindow(fake, 'room', new Date(iso));
    assert.equal(window.isClosed, true);
    assert.equal(window.maxMinutes, 0);
  }
  assert.equal(checkinWindow(fake, 'room', new Date('2026-10-14T11:00:00Z')).isClosed, false);
});
test('PUT /mine answers 409 CLOSED outside opening hours', async () => {
  mock.timers.enable({ apis: ['Date'], now: new Date('2026-10-14T08:00:00Z') });
  try {
    const call = checkinsHarness(async () => assert.fail('must not write'));
    const response = await call('put', '/mine', { roomId: 'west-bldg-w503', durationMinutes: 30 });
    assert.equal(response.statusCode, 409);
    assert.equal(response.body.code, 'CLOSED');
    assert.equal(response.body.error, 'Check-ins are available from 7:00 AM to 11:00 PM.');
  } finally {
    mock.timers.reset();
  }
});
test('duration rejects malformed, fractional, zero and excessive input', () => {
  for (const value of [undefined, null, '30', -1, 0, 1.5, 61]) assert.throws(() => validateDuration(value, 60));
  validateDuration(60, 60);
});
test('current dataset supports known rooms and rejects unknown room IDs', () => {
  assert.equal(typeof checkinWindow(engine, 'west-bldg-w503', new Date('2026-10-18T16:00:00Z')).maxMinutes, 'number');
  assert.throws(() => checkinWindow(engine, 'not-a-room'), { code: 'UNKNOWN_ROOM' });
});

test('routes filter expired stays, omit identities, restrict writes to the authenticated user, and report conflicts', async () => {
  const now = Date.now();
  const stored = { _id: 'alice', roomId: 'room', startedAt: new Date(now - 1000), endsAt: new Date(now + 60000) };
  let observedFilter;
  const collection = {
    aggregate(pipeline) {
      assert.ok(pipeline[0].$match.endsAt.$gt instanceof Date);
      return { toArray: async () => [{ _id: 'room', count: 3 }] };
    },
    async findOne(filter) { observedFilter = filter; return stored; },
    async updateOne(filter, update) { observedFilter = filter; assert.ok(update.$set.endsAt instanceof Date); },
    async findOneAndUpdate(filter, update, options) {
      observedFilter = filter;
      if (!Array.isArray(update)) return null;
      assert.equal(options.upsert, true);
      assert.ok(filter.$or[1].endsAt.$lte instanceof Date);
      assert.ok(update[0].$set.endsAt instanceof Date);
      throw Object.assign(new Error('duplicate key'), { code: 11000 });
    },
  };
  const router = checkinsRouter({ collection: () => collection });
  async function call(method, path, body = {}) {
    const layer = router.stack.find(item => item.route?.path === path && item.route.methods[method]);
    const res = { statusCode: 200, body: null,
      status(value) { this.statusCode = value; return this; },
      json(value) { this.body = value; return this; }, end() {} };
    await layer.route.stack.at(-1).handle({ body, user: { userId: 'alice' } }, res, error => { throw error; });
    return res;
  }
  assert.deepEqual((await call('get', '/counts')).body, { room: 3 });
  assert.deepEqual(Object.keys((await call('get', '/mine')).body).sort(), ['endsAt', 'roomId', 'startedAt']);
  assert.equal(observedFilter._id, 'alice');
  assert.ok(observedFilter.endsAt.$gt instanceof Date);
  assert.equal((await call('delete', '/mine', { userId: 'bob' })).statusCode, 204);
  assert.equal(observedFilter._id, 'alice');
  assert.ok(observedFilter.endsAt.$gt instanceof Date);
  // Pick a free room using the same current schedule, regardless of when this test runs.
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map(p => [p.type, p.value]));
  const room = engine.findAvailableRooms({ day: parts.weekday, time: `${parts.hour}:${parts.minute}` }).find(r => checkinWindow(engine, r.roomId).maxMinutes >= 1);
  if (room) {
    const response = await call('put', '/mine', { roomId: room.roomId, durationMinutes: 1, userId: 'bob' });
    assert.equal(response.statusCode, 409);
    assert.equal(response.body.code, 'ALREADY_CHECKED_IN');
    assert.equal(observedFilter._id, 'alice');
  }
});

function checkinsHarness(onFindOneAndUpdate) {
  const collection = { findOneAndUpdate: onFindOneAndUpdate, async updateOne() {} };
  const router = checkinsRouter({ collection: () => collection });
  return async function call(method, path, body = {}) {
    const layer = router.stack.find(item => item.route?.path === path && item.route.methods[method]);
    const res = { statusCode: 200, body: null,
      status(value) { this.statusCode = value; return this; },
      json(value) { this.body = value; return this; }, end() {} };
    await layer.route.stack.at(-1).handle({ body, user: { userId: 'alice' } }, res, error => { throw error; });
    return res;
  };
}

test('check-in write routes have a rate limiter before the handler', () => {
  const router = checkinsRouter({ collection: () => ({}) });
  for (const method of ['put', 'delete']) {
    const layer = router.stack.find(item => item.route?.path === '/mine' && item.route.methods[method]);
    assert.ok(layer.route.stack.length > 1);
  }
  const read = router.stack.find(item => item.route?.path === '/mine' && item.route.methods.get);
  assert.equal(read.route.stack.length, 1);
});

test('check-in rejects a missing, blank or non-string roomId with 400', async () => {
  const call = checkinsHarness(async () => { throw new Error('should not write'); });
  for (const roomId of [undefined, null, 5, {}, '', '   ']) {
    const response = await call('put', '/mine', { roomId, durationMinutes: 1 });
    assert.equal(response.statusCode, 400);
    assert.equal(typeof response.body.error, 'string');
  }
});

test('check-in stores the trimmed roomId', async () => {
  let stored;
  const call = checkinsHarness(async (filter, update) => {
    stored = { filter, update };
    return { roomId: update[0].$set.roomId.$literal, logId: update[0].$set.logId.$cond[2] };
  });
  // Use a room free right now; skip when the schedule leaves none (like the test above).
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map(p => [p.type, p.value]));
  const room = engine.findAvailableRooms({ day: parts.weekday, time: `${parts.hour}:${parts.minute}` }).find(r => checkinWindow(engine, r.roomId).maxMinutes >= 2);
  if (!room) return;
  const response = await call('put', '/mine', { roomId: `  ${room.roomId} `, durationMinutes: 1 });
  assert.equal(response.statusCode, 200);
  assert.equal(stored.update[0].$set.roomId.$literal, room.roomId);
  assert.equal(stored.filter.$or[0].roomId, room.roomId);
});
