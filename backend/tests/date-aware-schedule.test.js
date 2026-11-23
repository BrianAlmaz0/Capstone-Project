import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAvailabilityEngine } from '../../web-scraper/lib/availability-engine.js';
import { fakeData } from '../../web-scraper/test/fixtures/fake-terms.js';
import availabilityRouter, { engine as realEngine, resolveSearchDate } from '../routes/availability.js';
import adminRouter from '../routes/admin.js';
import discussionsRouter from '../routes/discussions.js';
import { checkinWindow } from '../services/checkins.js';
import { plannedDayTimeline, plannedSessionWindow } from '../services/planned-sessions.js';

// Fake terms (see web-scraper/test/fixtures/fake-terms.js): west-bldg-w101 has a Fall class
// every weekday 10:00-11:00 until 2026-12-21 and none in the winter gap; baker-btb101 never
// has classes.
const fake = createAvailabilityEngine(fakeData(), { today: '2026-12-01' });

test('a check-in is blocked by a Fall class on its last day and free the day after', () => {
  // 10:30 in New York: 2026-12-21 is a Monday, 2026-12-22 a Tuesday.
  const lastDay = checkinWindow(fake, 'west-bldg-w101', new Date('2026-12-21T15:30:00Z'));
  assert.equal(lastDay.isOccupied, true);
  assert.equal(lastDay.maxMinutes, 0);

  const gap = checkinWindow(fake, 'west-bldg-w101', new Date('2026-12-22T15:30:00Z'));
  assert.equal(gap.isOccupied, false);
  assert.equal(gap.nextClass, null);
  assert.equal(gap.maxMinutes, 180);
});

test('check-ins use the New York date, not the UTC date', () => {
  // 2026-12-22 02:30 UTC is still Monday 2026-12-21 9:30 PM in New York: the class is over,
  // but the New York date is the last Fall day, so the room has no later class either way.
  const late = checkinWindow(fake, 'west-bldg-w101', new Date('2026-12-22T02:30:00Z'));
  assert.equal(late.isOccupied, false);
  // 2027-01-04 15:30Z is the first Winter Monday: W102 is busy, W101 is not.
  const winter = new Date('2027-01-04T15:30:00Z');
  assert.equal(checkinWindow(fake, 'west-bldg-w102', winter).isOccupied, true);
  assert.equal(checkinWindow(fake, 'west-bldg-w101', winter).isOccupied, false);
});

test('a room with no classes can be checked into in any term', () => {
  const window = checkinWindow(fake, 'baker-btb101', new Date('2026-12-21T15:30:00Z'));
  assert.equal(window.isOccupied, false);
  assert.equal(window.maxMinutes, 180);
});

test('plans use the plan date: a Fall class does not block a winter-gap date', () => {
  const now = new Date('2026-12-20T15:00:00Z'); // Sunday; the next seven days are allowed
  const busy = plannedSessionWindow(fake, 'west-bldg-w101', { date: '2026-12-21', time: '10:30' }, now);
  assert.equal(busy.isOccupied, true);
  assert.equal(busy.maxMinutes, 0);

  const free = plannedSessionWindow(fake, 'west-bldg-w101', { date: '2026-12-22', time: '10:30' }, now);
  assert.equal(free.isOccupied, false);
  assert.equal(free.maxMinutes, 180);
});

test('a plan timeline lists classes only on dates the class meets', () => {
  const now = new Date('2026-12-20T15:00:00Z');
  const onLastDay = plannedDayTimeline(fake, 'west-bldg-w101', '2026-12-21', now);
  assert.deepEqual(onLastDay.classes, [{ startTime: '10:00', endTime: '11:00' }]);
  const gap = plannedDayTimeline(fake, 'west-bldg-w101', '2026-12-22', now);
  assert.deepEqual(gap.classes, []);
});

test('plans on a Winter date see Winter classes only', () => {
  const now = new Date('2027-01-03T15:00:00Z');
  const first = plannedDayTimeline(fake, 'west-bldg-w102', '2027-01-04', now);
  assert.equal(first.classes.length, 1);
  assert.equal(plannedDayTimeline(fake, 'west-bldg-w102', '2027-01-09', now).classes.length, 0);
});

test('a day-only search resolves to the next such weekday in New York, today included', () => {
  // 2026-11-22 is a Sunday.
  const sunday = new Date('2026-11-22T17:00:00Z');
  assert.equal(resolveSearchDate({ day: 'sunday' }, sunday), '2026-11-22');
  assert.equal(resolveSearchDate({ day: 'monday' }, sunday), '2026-11-23');
  assert.equal(resolveSearchDate({ day: 'Saturday' }, sunday), '2026-11-28');
  // Late Sunday night in New York is already Monday in UTC.
  const lateSunday = new Date('2026-11-23T03:30:00Z');
  assert.equal(resolveSearchDate({ day: 'sunday' }, lateSunday), '2026-11-22');
  assert.equal(resolveSearchDate({ day: 'monday' }, lateSunday), '2026-11-23');
});

test('an explicit search date wins, and must agree with the day', () => {
  const now = new Date('2026-11-22T17:00:00Z');
  assert.equal(resolveSearchDate({ date: '2026-12-22' }, now), '2026-12-22');
  assert.equal(resolveSearchDate({ day: 'tuesday', date: '2026-12-22' }, now), '2026-12-22');
  assert.throws(() => resolveSearchDate({ day: 'monday', date: '2026-12-22' }, now),
    { code: 'DATE_DAY_MISMATCH' });
  assert.throws(() => resolveSearchDate({ date: '2026-02-30' }, now), { code: 'INVALID_DATE' });
  assert.throws(() => resolveSearchDate({ day: 'someday' }, now), { code: 'INVALID_DAY' });
  assert.throws(() => resolveSearchDate({}, now), { code: 'INVALID_DAY' });
});

async function search(query) {
  const layer = availabilityRouter().stack.find(
    (item) => item.route?.path === '/' && item.route.methods.get,
  );
  const res = {
    code: 200,
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; return this; },
  };
  await layer.route.stack.at(-1).handle({ query }, res, (error) => { throw error; });
  return res;
}

test('GET /api/availability accepts an explicit date and ignores classes on other dates', async () => {
  // Real data: pick a room with a class on a Monday in the middle of Fall.
  const monday = '2026-10-05';
  const free = realEngine.findAvailableRooms({ date: monday, time: '10:00' });
  const busyId = realEngine.findAvailableRooms({ date: '2027-01-11', time: '10:00' })
    .map((item) => item.roomId)
    .find((id) => !free.some((item) => item.roomId === id));
  assert.ok(busyId, 'expected a room that is busy in Fall and free in January');

  const inFall = await search({ date: monday, time: '10:00' });
  assert.equal(inFall.code, 200);
  assert.equal(inFall.body.results.some((item) => item.roomId === busyId), false);

  const inWinter = await search({ date: '2027-01-11', time: '10:00' });
  assert.equal(inWinter.code, 200);
  assert.equal(inWinter.body.results.some((item) => item.roomId === busyId), true);

  const withDay = await search({ day: 'monday', date: monday, time: '10:00' });
  assert.equal(withDay.code, 200);
  assert.equal(withDay.body.results.length, inFall.body.results.length);
});

test('GET /api/availability rejects a date that disagrees with the day or is malformed', async () => {
  const mismatch = await search({ day: 'tuesday', date: '2026-10-05', time: '10:00' });
  assert.equal(mismatch.code, 400);
  assert.equal(mismatch.body.code, 'DATE_DAY_MISMATCH');
  for (const date of ['2026-02-30', 'abc', '']) {
    const bad = await search({ day: 'monday', date, time: '10:00' });
    assert.equal(bad.code, 400, date);
    assert.equal(bad.body.code, 'INVALID_DATE', date);
  }
  const noDay = await search({ time: '10:00' });
  assert.equal(noDay.code, 400);
  assert.equal(noDay.body.code, 'INVALID_DAY');
});

test('GET /api/availability with only a day still works', async () => {
  const res = await search({ day: 'monday', time: '10:00' });
  assert.equal(res.code, 200);
  assert.ok(Array.isArray(res.body.results));
  assert.equal(typeof res.body.metadata.term, 'string');
});

function adminCall(router, roomId) {
  const layer = router.stack.find((item) => item.route?.path === '/rooms/:roomId/checkins');
  const res = {
    code: 200,
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; return this; },
  };
  return layer.route.stack.at(-1).handle({ params: { roomId }, query: {} }, res, (e) => { throw e; })
    .then(() => ({ res }));
}

test('admin room check-in history finds a room that has no classes in any term', async () => {
  const db = { collection: () => ({ find: () => ({ sort() { return this; }, skip() { return this; },
    limit() { return this; }, async toArray() { return []; } }) }) };
  const router = adminRouter(db, fake);
  const known = await adminCall(router, 'baker-btb101');
  assert.equal(known.res.code, 200);
  const missing = await adminCall(router, 'no-such-room');
  assert.equal(missing.res.code, 404);
});

test('discussion posts accept a room with no classes and reject an unknown room', async () => {
  const inserted = [];
  const collections = {
    roomUpdates: { insertOne: async (doc) => { inserted.push(doc); return { insertedId: 'id1' }; } },
    users: { findOne: async () => ({ name: 'Maria Gonzalez' }) },
  };
  const router = discussionsRouter({ collection: (name) => collections[name] || {} }, fake);
  const post = router.stack.find(
    (item) => item.route?.path === '/room/:roomId' && item.route.methods.post,
  ).route.stack.at(-1);
  async function send(roomId) {
    const res = {
      code: 200,
      status(code) { this.code = code; return this; },
      json(body) { this.body = body; return this; },
    };
    const req = {
      params: { roomId },
      user: { userId: 'a'.repeat(24) },
      body: { category: 'general', text: 'Hello' },
    };
    await post.handle(req, res, (e) => { throw e; });
    return res;
  }
  const ok = await send('baker-btb101');
  assert.equal(ok.code, 201);
  assert.equal(inserted.length, 1);
  assert.equal(inserted[0].roomId, 'baker-btb101');
  const bad = await send('no-such-room');
  assert.equal(bad.code, 400);
  assert.match(bad.body.error, /unknown room ID/);
  assert.equal(inserted.length, 1);
});
