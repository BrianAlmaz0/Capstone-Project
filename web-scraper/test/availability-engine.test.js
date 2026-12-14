import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createAvailabilityEngine, AvailabilityError } from '../lib/availability-engine.js';
import {
  normalizeDay,
  normalizeScheduleData,
  parse24HourTime,
  parseDaysAndTime,
  parseDisplayTime,
} from '../lib/schedule-model.js';

const fixtureRooms = [
  room('West Bldg W101', 'West Building', 1),
  room('West Bldg W102', 'West Building', 1),
  room('North Bldg 201', 'North Building', 2),
];

const fixtureSections = [
  section('10001', 'West Bldg W101', ['Mo 10:00AM - 11:00AM'], 'First Class'),
  section('10002', 'West Bldg W101', ['Mo 12:00PM - 1:00PM'], 'Second Class'),
  section('10003', 'West Bldg W102', ['Mo 9:30AM - 10:30AM'], 'Morning Class'),
  section('10004', 'North Bldg 201', ['TuTh 2:00PM - 3:00PM'], 'Two Day Class'),
  section(
    '10005',
    'North Bldg 201',
    ['MoWeFr 8:00AM - 9:00AM', 'Sa 10:00AM - 11:00AM'],
    'Multiple Blocks',
  ),
];

const fixtureSummary = {
  institution: 'Hunter College',
  totalRooms: fixtureRooms.length,
  terms: [{
    term: '2026 Fall Term',
    scrapedAt: '2026-10-04T06:35:24.504Z',
    complete: true,
    failedSubjects: [],
    totalSectionsParsed: fixtureSections.length,
  }],
};

// A day-only query means the next such weekday on or after this Monday.
const engine = createAvailabilityEngine(
  { sections: fixtureSections, rooms: fixtureRooms, summary: fixtureSummary },
  { today: '2026-10-05' },
);

test('parses noon, midnight, 24-hour times, and combined CUNY day codes', () => {
  assert.equal(parseDisplayTime('12:00AM'), 0);
  assert.equal(parseDisplayTime('12:00PM'), 720);
  assert.equal(parseDisplayTime('7:15PM'), 1155);
  assert.equal(parse24HourTime('00:00'), 0);
  assert.equal(parse24HourTime('23:59'), 1439);
  assert.deepEqual(parseDaysAndTime('MoWeFr 10:00AM - 10:50AM').days, ['Mo', 'We', 'Fr']);
  assert.deepEqual(parseDaysAndTime('TuTh 2:00PM - 3:00PM').days, ['Tu', 'Th']);
  assert.equal(normalizeDay('Thursday'), 'Th');
  assert.equal(normalizeDay('Thu'), 'Th');
});

test('uses inclusive class starts and exclusive class ends', () => {
  const atStart = engine.findAvailableRooms({ day: 'Monday', time: '10:00' });
  assert.equal(atStart.some((result) => result.roomId === 'west-bldg-w101'), false);

  const atEnd = engine.findAvailableRooms({ day: 'Monday', time: '11:00' });
  const roomResult = atEnd.find((result) => result.roomId === 'west-bldg-w101');
  assert.ok(roomResult);
  assert.equal(roomResult.availableForMinutes, 60);
  assert.equal(roomResult.availableUntil, '12:00');
  assert.equal(roomResult.nextClass.classNumber, '10002');

  const nextStart = engine.findAvailableRooms({ day: 'Monday', time: '12:00' });
  assert.equal(nextStart.some((result) => result.roomId === 'west-bldg-w101'), false);
});

test('returns null availability duration when a room has no later class', () => {
  const results = engine.findAvailableRooms({ day: 'Monday', time: '14:00' });
  assert.ok(results.length > 0);
  assert.ok(results.every((result) => result.availableForMinutes === null));
  assert.ok(results.every((result) => result.availableUntil === null));
  assert.ok(results.every((result) => result.nextClass === null));
});

test('applies building and floor filters and returns Sunday rooms', () => {
  const west = engine.findAvailableRooms({
    day: 'Monday',
    time: '11:00',
    building: 'West Building',
    floor: 1,
  });
  assert.deepEqual(west.map((result) => result.roomId).sort(), [
    'west-bldg-w101',
    'west-bldg-w102',
  ]);

  const sunday = engine.findAvailableRooms({ day: 'Sunday', time: '12:00' });
  assert.equal(sunday.length, fixtureRooms.length);
});

test('reports a room schedule with past, current, and upcoming states', () => {
  const schedule = engine.getRoomSchedule({
    roomId: 'west-bldg-w101',
    day: 'Monday',
    time: '11:30',
  });
  assert.equal(schedule.isOccupied, false);
  assert.deepEqual(schedule.classes.map((item) => item.state), ['past', 'upcoming']);
  assert.deepEqual(schedule.classes[0].instructors, ['Test Instructor']);
  assert.equal(schedule.classes[0].courseTopic, 'First Class');
});

test('includes the full selected-day schedule with each available room', () => {
  const results = engine.findAvailableRooms({ day: 'Monday', time: '11:00' });
  const room = results.find((result) => result.roomId === 'west-bldg-w101');

  assert.ok(room);
  assert.deepEqual(room.schedule.map((item) => item.state), ['past', 'upcoming']);
  assert.deepEqual(room.schedule[1].instructors, ['Test Instructor']);
  assert.equal(room.schedule[1].classNumber, '10002');
});

test('exposes filter options and Fall 2026 metadata', () => {
  const filters = engine.getFilterOptions();
  assert.deepEqual(filters.buildings, ['North Building', 'West Building']);
  assert.deepEqual(filters.floorsByBuilding['West Building'], ['1']);

  const metadata = engine.getMetadata();
  assert.equal(metadata.term, '2026 Fall Term');
  assert.equal(metadata.scheduleType, 'typical-week');
  assert.equal(metadata.totalSections, fixtureSections.length);
});

test('uses stable validation error codes', () => {
  assertError(() => engine.findAvailableRooms({ day: 'Funday', time: '12:00' }), 'INVALID_DAY');
  assertError(() => engine.findAvailableRooms({ day: 'Monday', time: '2:00' }), 'INVALID_TIME');
  assertError(
    () => engine.findAvailableRooms({ day: 'Monday', time: '12:00', building: 'Fake' }),
    'UNKNOWN_BUILDING',
  );
  assertError(
    () => engine.findAvailableRooms({
      day: 'Monday',
      time: '12:00',
      building: 'West Building',
      floor: 17,
    }),
    'UNKNOWN_FLOOR',
  );
  assertError(
    () => engine.getRoomSchedule({ roomId: 'missing', day: 'Monday', time: '12:00' }),
    'UNKNOWN_ROOM',
  );
});

test('rejects incomplete and mismatched dataset files', () => {
  assertError(
    () => createAvailabilityEngine({
      sections: fixtureSections,
      rooms: fixtureRooms,
      summary: {
        ...fixtureSummary,
        terms: [{ ...fixtureSummary.terms[0], complete: false }],
      },
    }),
    'INCOMPLETE_DATASET',
  );
  assertError(
    () => createAvailabilityEngine({
      sections: fixtureSections,
      rooms: fixtureRooms,
      summary: { ...fixtureSummary, totalRooms: 99 },
    }),
    'DATASET_COUNT_MISMATCH',
  );
  assertError(
    () => createAvailabilityEngine({
      sections: fixtureSections,
      rooms: fixtureRooms,
      summary: {
        ...fixtureSummary,
        terms: [{ ...fixtureSummary.terms[0], totalSectionsParsed: 1 }],
      },
    }),
    'DATASET_COUNT_MISMATCH',
  );
  assertError(
    () => createAvailabilityEngine({
      sections: [{ ...fixtureSections[0], term: 'Unlisted Term' }, ...fixtureSections.slice(1)],
      rooms: fixtureRooms,
      summary: fixtureSummary,
    }),
    'INVALID_SECTION',
  );
});

// The committed data changes with every refresh, so this checks it loads whole, not its counts
// (test/committed-data.test.js checks the rest)
test('normalizes the committed dataset without errors', () => {
  const sections = readJson('data/hunter-all-subjects-schedule.json');
  const rooms = readJson('data/hunter-room-inventory.json');
  const summary = readJson('data/scrape-summary.json');
  const normalized = normalizeScheduleData({ sections, rooms, summary });

  assert.equal(normalized.sections.length, sections.length);
  assert.equal(normalized.rooms.length, rooms.length);
  assert.ok(normalized.sections.every((item) => item.classNumber && item.meetingBlocks.length));
  assert.deepEqual(
    normalized.terms.map((item) => item.term),
    summary.terms.map((item) => item.term),
  );
});

function room(name, building, floor) {
  return {
    room: name,
    building,
    floor,
    normalizedRoomName: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    firstSeenTerm: '2026 Fall Term',
    lastSeenTerm: '2026 Fall Term',
  };
}

function section(classNumber, roomName, daysAndTimes, courseTopic) {
  return {
    term: '2026 Fall Term',
    subjectCode: 'TEST',
    subjectName: 'Test Subject',
    classNumber,
    section: '01-LEC Regular',
    courseTopic,
    instructionMode: 'In Person',
    instructor: ['Test Instructor'],
    meetingDates: '08/28/2026 - 12/21/2026',
    daysAndTimes,
    room: roomName,
  };
}

function assertError(callback, code) {
  assert.throws(callback, (error) => error instanceof AvailabilityError && error.code === code);
}

function readJson(file) {
  return JSON.parse(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'));
}
