import { test } from 'node:test';
import assert from 'node:assert/strict';
import { engine } from '../routes/availability.js';
import plannedSessionsRouter from '../routes/planned-sessions.js';
import {
  newYorkLocalToDate,
  plannedDayTimeline,
  plannedSessionWindow,
  validatePlannedDuration,
} from '../services/planned-sessions.js';

test('converts New York local selections to exact instants across daylight saving time', () => {
  assert.equal(newYorkLocalToDate('2026-11-02', '10:00').toISOString(), '2026-11-02T15:00:00.000Z');
  assert.throws(() => newYorkLocalToDate('2026-03-08', '02:30'), { code: 'INVALID_START' });
});

test('uses the selected weekday and limits plans by the next class', () => {
  const fake = { getRoomSchedule(query) {
    assert.deepEqual(query, { roomId: 'west-bldg-w415', day: 'Monday', time: '10:00' });
    return { isOccupied: false, classes: [{ state: 'upcoming', startTime: '11:15' }] };
  } };
  const result = plannedSessionWindow(fake, 'west-bldg-w415', { date: '2026-11-02', time: '10:00' }, new Date('2026-11-01T15:00:00Z'));
  assert.equal(result.maxMinutes, 75);
});

test('returns opening hours and class blocks for a plan day', () => {
  const fake = { getRoomSchedule(query) {
    assert.deepEqual(query, { roomId: 'west-bldg-w415', day: 'Monday', time: '07:00' });
    return { classes: [
      { startTime: '09:30', endTime: '10:45', subjectCode: 'TEST' },
      { startTime: '14:00', endTime: '15:15', subjectCode: 'TEST' },
    ] };
  } };
  const result = plannedDayTimeline(
    fake,
    'west-bldg-w415',
    '2026-11-02',
    new Date('2026-11-01T15:00:00Z'),
  );
  assert.deepEqual(result, {
    date: '2026-11-02',
    openTime: '07:00',
    closeTime: '23:00',
    minDurationMinutes: 15,
    maxDurationMinutes: 180,
    classes: [
      { startTime: '09:30', endTime: '10:45' },
      { startTime: '14:00', endTime: '15:15' },
    ],
  });
});

test('rejects occupied, past, outside-hours, and dates beyond the seven-day picker', () => {
  const free = { getRoomSchedule: () => ({ isOccupied: false, classes: [] }) };
  const occupied = { getRoomSchedule: () => ({ isOccupied: true, classes: [] }) };
  const now = new Date('2026-11-01T15:00:00Z');
  assert.equal(plannedSessionWindow(occupied, 'room', { date: '2026-11-02', time: '10:00' }, now).maxMinutes, 0);
  assert.throws(() => plannedSessionWindow(free, 'room', { date: '2026-11-01', time: '09:00' }, now), { code: 'PAST_START' });
  assert.throws(() => plannedSessionWindow(free, 'room', { date: '2026-11-02', time: '06:30' }, now), { code: 'OUTSIDE_HOURS' });
  assert.throws(() => plannedSessionWindow(free, 'room', { date: '2026-11-08', time: '10:00' }, now), { code: 'START_TOO_LATE' });
});

test('planned durations require at least 15 whole minutes and respect the schedule limit', () => {
  for (const value of [undefined, '30', 1, 14, 30.5, 61]) assert.throws(() => validatePlannedDuration(value, 60), { code: 'INVALID_DURATION' });
  validatePlannedDuration(15, 60);
  assert.throws(() => validatePlannedDuration(10, 10), { code: 'WINDOW_TOO_SHORT' });
  validatePlannedDuration(60, 60);
});

// Finds a room/date/time that is free and at least 15 minutes long within the next week.
function findPlannableSlot() {
  const now = new Date();
  for (let offset = 1; offset <= 6; offset += 1) {
    const when = new Date(now.getTime() + offset * 86_400_000);
    const date = when.toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
    const day = when.toLocaleDateString('en-US', { timeZone: 'America/New_York', weekday: 'long' });
    for (const time of ['10:00', '12:00', '14:00', '16:00']) {
      for (const room of engine.findAvailableRooms({ day, time }).slice(0, 5)) {
        const window = plannedSessionWindow(engine, room.roomId, { date, time }, now);
        if (window.maxMinutes >= 15) return { roomId: room.roomId, date, time };
      }
    }
  }
  return null;
}

function plansHarness({ upcoming = 0 } = {}) {
  const calls = { inserted: [], counts: [], overlap: [] };
  const collection = {
    async countDocuments(filter) { calls.counts.push(filter); return upcoming; },
    async findOne(filter) { calls.overlap.push(filter); return null; },
    async insertOne(doc) { calls.inserted.push(doc); return { insertedId: { toString: () => 'id1' } }; },
    // The post-insert race check (see planned-sessions-race.test.js) finds no other plans here
    find() { return { toArray: async () => [] }; },
    async deleteOne() {},
  };
  const router = plannedSessionsRouter({ collection: () => collection });
  async function call(method, path, { body = {}, params = {}, query = {} } = {}) {
    const layer = router.stack.find(item => item.route?.path === path && item.route.methods[method]);
    const res = { statusCode: 200, body: null,
      status(value) { this.statusCode = value; return this; },
      json(value) { this.body = value; return this; }, end() {} };
    const req = { body, params, query, user: { userId: 'alice' } };
    await layer.route.stack.at(-1).handle(req, res, error => { throw error; });
    return res;
  }
  return { call, calls, router };
}

test('plan write routes have a rate limiter; reads do not', () => {
  const { router } = plansHarness();
  const find = (method, path) => router.stack.find(
    item => item.route?.path === path && item.route.methods[method],
  );
  assert.ok(find('post', '/mine').route.stack.length > 1);
  assert.ok(find('delete', '/mine/:id').route.stack.length > 1);
  assert.equal(find('get', '/mine').route.stack.length, 1);
});

test('plans reject a missing, blank or non-string roomId with 400', async () => {
  const { call, calls } = plansHarness();
  for (const roomId of [undefined, null, 7, ['a'], '', '  ']) {
    const response = await call('post', '/mine', {
      body: { roomId, date: '2026-11-02', time: '10:00', durationMinutes: 30 },
    });
    assert.equal(response.statusCode, 400);
    assert.equal(typeof response.body.error, 'string');
  }
  assert.equal(calls.inserted.length, 0);
});

test('plans store the trimmed roomId and allow a 10th plan', async (t) => {
  const slot = findPlannableSlot();
  if (!slot) return t.skip('no free slot in the current dataset');
  const { call, calls } = plansHarness({ upcoming: 9 });
  const response = await call('post', '/mine', {
    body: { ...slot, roomId: `  ${slot.roomId}  `, durationMinutes: 15 },
  });
  assert.equal(response.statusCode, 201);
  assert.equal(response.body.roomId, slot.roomId);
  assert.equal(calls.inserted[0].roomId, slot.roomId);
  assert.equal(calls.counts[0].userId, 'alice');
  assert.equal(calls.counts[0].cancelledAt, null);
  assert.ok(calls.counts[0].endsAt.$gt instanceof Date);
});

test('plans refuse an 11th upcoming plan with TOO_MANY_PLANS and do not insert', async (t) => {
  const slot = findPlannableSlot();
  if (!slot) return t.skip('no free slot in the current dataset');
  const { call, calls } = plansHarness({ upcoming: 10 });
  const response = await call('post', '/mine', { body: { ...slot, durationMinutes: 15 } });
  assert.equal(response.statusCode, 409);
  assert.equal(response.body.code, 'TOO_MANY_PLANS');
  assert.equal(calls.inserted.length, 0);
});

test('count route queries the trimmed roomId', async () => {
  const { call, calls } = plansHarness();
  const response = await call('get', '/room/:roomId/count', {
    params: { roomId: ' room-x ' },
    query: { at: '2026-11-02T15:00:00Z' },
  });
  assert.equal(response.statusCode, 200);
  assert.equal(calls.counts[0].roomId, 'room-x');
});
