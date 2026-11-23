import test from 'node:test';
import assert from 'node:assert/strict';
import { AvailabilityError, createAvailabilityEngine } from '../lib/availability-engine.js';
import {
  fakeData, fakeRooms, fakeSection, fakeSummaryEntry, FALL, SPRING, SUMMER, WINTER,
} from './fixtures/fake-terms.js';
import { planRefresh } from '../lib/term-plan.js';
import { termDateRange } from '../lib/schedule-merge.js';

const engineAt = (today = '2026-10-05') => createAvailabilityEngine(fakeData(), { today });
const engine = engineAt();

const freeRooms = (query, e = engine) => e.findAvailableRooms(query).map((item) => item.roomId);
const isFree = (roomId, date, time = '10:30') => freeRooms({ date, time }).includes(roomId);

function assertError(callback, code) {
  assert.throws(callback, (error) => error instanceof AvailabilityError && error.code === code);
}

test('a class blocks its room on its first and last meeting dates, inclusive', () => {
  // Fall: 2026-08-28 (Fri) through 2026-12-21 (Mon)
  assert.equal(isFree('west-bldg-w101', '2026-08-27'), true);
  assert.equal(isFree('west-bldg-w101', '2026-08-28'), false);
  assert.equal(isFree('west-bldg-w101', '2026-12-21'), false);
  assert.equal(isFree('west-bldg-w101', '2026-12-22'), true);
});

test('winter classes block only from the first to the last winter day', () => {
  assert.equal(isFree('west-bldg-w102', '2026-12-31'), true);
  assert.equal(isFree('west-bldg-w102', '2027-01-04'), false);
  assert.equal(isFree('west-bldg-w102', '2027-01-25'), false);
  assert.equal(isFree('west-bldg-w102', '2027-01-26'), true);
});

test('the gap between Winter and Spring is free, and Spring blocks from its first day', () => {
  for (const room of ['west-bldg-w101', 'west-bldg-w102', 'north-bldg-201']) {
    assert.equal(isFree(room, '2027-01-26'), true, room);
  }
  assert.equal(isFree('west-bldg-w101', '2027-01-27'), false);
  assert.equal(isFree('west-bldg-w101', '2027-05-24'), false);
  assert.equal(isFree('west-bldg-w101', '2027-05-25'), true);
});

test('a Fall class does not block a Spring date, and a Fall-only room is free in Spring', () => {
  assert.equal(isFree('north-bldg-201', '2026-12-14'), false);
  assert.equal(isFree('north-bldg-201', '2027-02-03'), true);
});

test('two summer sessions block only their own dates', () => {
  const at = (date) => isFree('east-bldg-e301', date, '13:30');
  assert.equal(at('2027-05-25'), true);
  assert.equal(at('2027-05-26'), false);
  assert.equal(at('2027-06-10'), false);
  assert.equal(at('2027-06-11'), true); // between the sessions
  assert.equal(at('2027-06-14'), false);
  assert.equal(at('2027-07-01'), false);
  assert.equal(at('2027-07-02'), true);
});

test('a room with no classes in any term is always free', () => {
  for (const date of ['2026-10-05', '2027-02-03', '2027-06-15']) {
    assert.equal(isFree('baker-btb101', date), true, date);
  }
});

test('the weekday comes from the date, and a disagreeing day is an error', () => {
  // 2026-10-05 is a Monday.
  assert.equal(isFree('west-bldg-w101', '2026-10-05'), false);
  assertError(() => engine.findAvailableRooms({ date: '2026-10-05', day: 'Tuesday', time: '10:30' }),
    'DATE_DAY_MISMATCH');
  assertError(
    () => engine.getRoomSchedule({
      roomId: 'west-bldg-w101', date: '2026-10-05', day: 'Friday', time: '10:30',
    }),
    'DATE_DAY_MISMATCH',
  );
  // An agreeing day is accepted, in any spelling.
  assert.equal(freeRooms({ date: '2026-10-05', day: 'mon', time: '10:30' }).length, 3);
});

test('weekend dates have no classes', () => {
  assert.equal(isFree('west-bldg-w101', '2026-10-03'), true);
});

test('rejects malformed and impossible dates', () => {
  for (const date of ['10/05/2026', '2026-1-5', '2026-02-30', '2026-13-01', 'today', 20261005]) {
    assertError(() => engine.findAvailableRooms({ date, time: '10:30' }), 'INVALID_DATE');
  }
  assertError(
    () => engine.getRoomSchedule({ roomId: 'west-bldg-w101', date: '2026-02-30', time: '10:30' }),
    'INVALID_DATE',
  );
  assertError(() => engine.findAvailableRooms({ time: '10:30' }), 'INVALID_DAY');
});

test('getRoomSchedule is date-aware and reports the date', () => {
  const busy = engine.getRoomSchedule({
    roomId: 'west-bldg-w101', date: '2026-12-21', time: '10:30',
  });
  assert.equal(busy.date, '2026-12-21');
  assert.equal(busy.day, 'Monday');
  assert.equal(busy.isOccupied, true);
  assert.equal(busy.classes.length, 1);

  const free = engine.getRoomSchedule({
    roomId: 'west-bldg-w101', date: '2026-12-22', time: '10:30',
  });
  assert.equal(free.isOccupied, false);
  assert.deepEqual(free.classes, []);
});

test('a day-only query means the next such weekday, today included', () => {
  // 2026-12-21 is a Monday: the last Fall day.
  const onLastDay = engineAt('2026-12-21');
  assert.equal(freeRooms({ day: 'Monday', time: '10:30' }, onLastDay).includes('west-bldg-w101'),
    false);
  // From Tuesday 2026-12-22 the next Monday is 2026-12-28, after Fall ended.
  const after = engineAt('2026-12-22');
  assert.equal(freeRooms({ day: 'Monday', time: '10:30' }, after).includes('west-bldg-w101'),
    true);
  // The next Monday after 2027-01-01 is the first Winter day.
  const nearWinter = engineAt('2027-01-01');
  const rooms = freeRooms({ day: 'Monday', time: '10:30' }, nearWinter);
  assert.equal(rooms.includes('west-bldg-w102'), false);
});

test('rooms are looked up without regard to terms', () => {
  assert.equal(engine.hasRoom('baker-btb101'), true);
  assert.equal(engine.hasRoom(' west-bldg-w102 '), true);
  assert.equal(engine.hasRoom('nope'), false);
  assert.equal(engine.hasRoom(undefined), false);
});

test('metadata picks the current term, else the next, else the last that ended', () => {
  const termAt = (today) => engineAt(today).getMetadata();
  const cases = [
    ['2026-09-15', FALL, '2026-08-28', '2026-12-21'], // current
    ['2026-12-21', FALL, '2026-08-28', '2026-12-21'], // last day still current
    ['2026-12-22', WINTER, '2027-01-04', '2027-01-25'], // gap: next upcoming
    ['2027-01-04', WINTER, '2027-01-04', '2027-01-25'],
    ['2027-01-26', SPRING, '2027-01-27', '2027-05-24'], // gap between Winter and Spring
    ['2027-03-01', SPRING, '2027-01-27', '2027-05-24'],
    ['2027-05-25', SUMMER, '2027-05-26', '2027-07-01'],
    ['2027-06-11', SUMMER, '2027-05-26', '2027-07-01'], // between summer sessions
    ['2027-07-02', SUMMER, '2027-05-26', '2027-07-01'], // all ended: the last one
    ['2030-01-01', SUMMER, '2027-05-26', '2027-07-01'],
    ['2026-01-01', FALL, '2026-08-28', '2026-12-21'], // before everything: the first
  ];
  for (const [today, term, start, end] of cases) {
    const metadata = termAt(today);
    assert.equal(metadata.term, term, today);
    assert.equal(metadata.coverageStartDate, start, today);
    assert.equal(metadata.coverageEndDate, end, today);
    assert.equal(metadata.coverageNote, `Availability is based on the ${term} course schedule.`);
  }
});

test('metadata lists every term with its dates taken from the sections', () => {
  const metadata = engine.getMetadata();
  assert.deepEqual(metadata.terms, [
    { term: FALL, startDate: '2026-08-28', endDate: '2026-12-21', totalSections: 2 },
    { term: WINTER, startDate: '2027-01-04', endDate: '2027-01-25', totalSections: 1 },
    { term: SPRING, startDate: '2027-01-27', endDate: '2027-05-24', totalSections: 1 },
    { term: SUMMER, startDate: '2027-05-26', endDate: '2027-07-01', totalSections: 2 },
  ]);
  assert.equal(metadata.totalSections, 6);
  assert.equal(metadata.totalRooms, 5);
  assert.equal(metadata.scrapedAt, '2026-11-01T06:00:00.000Z');
});

test('today can be injected as a function and defaults to New York today', () => {
  let today = '2026-10-05';
  const moving = createAvailabilityEngine(fakeData(), { today: () => today });
  assert.equal(moving.getMetadata().term, FALL);
  today = '2027-02-01';
  assert.equal(moving.getMetadata().term, SPRING);
  const real = createAvailabilityEngine(fakeData());
  assert.match(real.getMetadata().coverageStartDate, /^\d{4}-\d{2}-\d{2}$/);
});

test('rejects a section whose term is missing from the summary', () => {
  const data = fakeData();
  data.summary.terms.pop();
  assertError(() => createAvailabilityEngine(data), 'INVALID_SECTION');
});

test('winter session classes listed inside the Spring term follow their own dates', () => {
  // CUNY may list the January intersession under "Spring Term" instead of a Winter term
  const time = 'MoTuWeThFr 10:00AM - 11:00AM';
  const sections = [
    fakeSection(SPRING, '1', 'West Bldg W101', '01/04/2027 - 01/25/2027', [time], 'Winter'),
    fakeSection(SPRING, '2', 'West Bldg W102', '01/27/2027 - 05/24/2027', [time], 'Regular'),
  ];
  const range = termDateRange(sections);
  assert.deepEqual(range, { startDate: '2027-01-04', endDate: '2027-05-24' });
  const rooms = fakeRooms();
  const summary = {
    institution: 'Hunter College',
    institutionCode: 'HTR01',
    totalRooms: rooms.length,
    terms: [fakeSummaryEntry(SPRING, sections, range.startDate, range.endDate)],
  };
  const e = createAvailabilityEngine({ sections, rooms, summary }, { today: '2027-01-10' });
  const free = (roomId, date) => freeRooms({ date, time: '10:30' }, e).includes(roomId);
  assert.equal(free('west-bldg-w101', '2026-12-28'), true);
  assert.equal(free('west-bldg-w101', '2027-01-04'), false);
  assert.equal(free('west-bldg-w101', '2027-01-25'), false);
  assert.equal(free('west-bldg-w101', '2027-01-26'), true);
  assert.equal(free('west-bldg-w102', '2027-01-25'), true);
  assert.equal(free('west-bldg-w102', '2027-01-27'), false);
  assert.equal(e.getMetadata().term, SPRING);
  // With no Winter term listed, the refresh goes from Fall straight to Spring
  const plan = planRefresh({
    summaryTerms: [{ term: FALL, startDate: '2026-08-28', endDate: '2026-12-21' }],
    availableLabels: ['2027 Summer Term', SPRING, FALL],
    today: '2026-11-29',
  });
  assert.deepEqual(plan.scrape, [FALL, SPRING]);
});
