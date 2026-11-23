import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRoomInventory, mergeRefresh, termDateRange } from '../lib/schedule-merge.js';
import {
  FALL, SPRING, SUMMER, WINTER, fakeData, fakeRoom, fakeSection,
} from './fixtures/fake-terms.js';

const TIME = ['MoTuWeThFr 10:00AM - 11:00AM'];

function scrapedTerm(term, sections, overrides = {}) {
  return {
    term,
    sections,
    scrapedAt: '2026-12-01T00:00:00.000Z',
    complete: true,
    failedSubjects: [],
    totalSubjectsAttempted: 5,
    totalSubjectsSuccessful: 5,
    ...overrides,
  };
}

const springSections = () => [
  fakeSection(SPRING, '3001', 'West Bldg W101', '01/27/2027 - 05/24/2027', TIME),
  fakeSection(SPRING, '3002', 'West Bldg W103', '01/27/2027 - 05/24/2027', TIME),
];

test('computes a term range from the earliest start and latest end', () => {
  const summer = fakeData().sections.filter((item) => item.term === SUMMER);
  assert.deepEqual(termDateRange(summer), { startDate: '2027-05-26', endDate: '2027-07-01' });
});

test('replaces a re-scraped term and leaves the others alone', () => {
  const existing = fakeData();
  const fresh = [fakeSection(FALL, '9999', 'North Bldg 201', '08/28/2026 - 12/18/2026', TIME)];
  const merged = mergeRefresh({ existing, scraped: [scrapedTerm(FALL, fresh)] });

  assert.deepEqual(merged.report, { added: [], updated: [FALL], dropped: [] });
  assert.deepEqual(merged.failures, []);
  const fall = merged.sections.filter((item) => item.term === FALL);
  assert.deepEqual(fall.map((item) => item.classNumber), ['9999']);
  assert.equal(merged.sections.length, 5); // 6 - 2 old Fall + 1 new
  const entry = merged.summary.terms.find((item) => item.term === FALL);
  assert.equal(entry.totalSectionsParsed, 1);
  assert.equal(entry.endDate, '2026-12-18');
  assert.equal(entry.scrapedAt, '2026-12-01T00:00:00.000Z');
  const winter = merged.summary.terms.find((item) => item.term === WINTER);
  assert.equal(winter.scrapedAt, '2026-11-01T06:00:00.000Z');
});

test('adds a new term in calendar order, with its dates from the data', () => {
  const existing = { ...fakeData() };
  existing.sections = existing.sections.filter((item) => item.term === FALL);
  existing.summary = { ...existing.summary, terms: existing.summary.terms.slice(0, 1) };
  const merged = mergeRefresh({ existing, scraped: [scrapedTerm(SPRING, springSections())] });

  assert.deepEqual(merged.report.added, [SPRING]);
  assert.deepEqual(merged.summary.terms.map((item) => item.term), [FALL, SPRING]);
  const added = merged.summary.terms[1];
  assert.equal(added.startDate, '2027-01-27');
  assert.equal(added.endDate, '2027-05-24');
  assert.equal(added.complete, true);
  assert.deepEqual(added.failedSubjects, []);
  assert.deepEqual(Object.keys(added), [
    'term', 'scrapedAt', 'complete', 'failedSubjects', 'totalSubjectsAttempted',
    'totalSubjectsSuccessful', 'totalSectionsParsed', 'startDate', 'endDate',
  ]);
  assert.equal(merged.sections.every((item) => Object.keys(item)[0] === 'term'), true);
});

test('drops terms and their sections, but keeps their rooms', () => {
  const existing = fakeData();
  const merged = mergeRefresh({ existing, scraped: [], drop: [FALL] });
  assert.deepEqual(merged.report.dropped, [FALL]);
  assert.equal(merged.sections.some((item) => item.term === FALL), false);
  assert.equal(merged.summary.terms.some((item) => item.term === FALL), false);
  // North Bldg 201 only had Fall classes and is still a room.
  assert.ok(merged.rooms.some((item) => item.room === 'North Bldg 201'));
  assert.equal(merged.rooms.length, existing.rooms.length);
  assert.equal(merged.summary.totalRooms, existing.rooms.length);
});

test('a failed or incomplete term keeps its previous sections and summary entry', () => {
  const existing = fakeData();
  for (const bad of [
    scrapedTerm(FALL, [], { complete: false, fatalError: 'boom' }),
    scrapedTerm(FALL, springSections(), { complete: false }),
    scrapedTerm(FALL, springSections(), { failedSubjects: [{ value: 'ENG' }] }),
    scrapedTerm(FALL, [], {}),
  ]) {
    const merged = mergeRefresh({ existing, scraped: [bad] });
    assert.equal(merged.failures.length, 1);
    assert.equal(merged.failures[0].term, FALL);
    assert.deepEqual(merged.sections, existing.sections);
    assert.deepEqual(merged.summary.terms, existing.summary.terms);
    assert.deepEqual(merged.report, { added: [], updated: [], dropped: [] });
  }
  assert.equal(
    mergeRefresh({ existing, scraped: [scrapedTerm(FALL, [], { fatalError: 'boom' })] })
      .failures[0].reason,
    'boom',
  );
});

test('a failed new term is not added, while a good one in the same run is', () => {
  const existing = fakeData();
  const merged = mergeRefresh({
    existing,
    scraped: [
      scrapedTerm('2027 Fall Term', [], { complete: false }),
      scrapedTerm(FALL, [fakeSection(FALL, '1', 'West Bldg W101', '08/28/2026 - 12/21/2026', TIME)]),
    ],
  });
  assert.deepEqual(merged.failures.map((item) => item.term), ['2027 Fall Term']);
  assert.equal(merged.summary.terms.some((item) => item.term === '2027 Fall Term'), false);
  assert.equal(merged.sections.filter((item) => item.term === FALL).length, 1);
});

test('a dropped term that failed to re-scrape is still dropped only if asked', () => {
  const merged = mergeRefresh({
    existing: fakeData(),
    scraped: [scrapedTerm(WINTER, [], { complete: false })],
    drop: [FALL],
  });
  assert.equal(merged.failures.length, 1);
  assert.equal(merged.summary.terms.some((item) => item.term === WINTER), true);
  assert.equal(merged.summary.terms.some((item) => item.term === FALL), false);
});

test('rooms are never removed, firstSeenTerm is stable, lastSeenTerm advances', () => {
  const existing = fakeData();
  const merged = mergeRefresh({ existing, scraped: [scrapedTerm(SPRING, springSections())] });
  const byName = Object.fromEntries(merged.rooms.map((room) => [room.room, room]));

  for (const room of existing.rooms) assert.ok(byName[room.room], room.room);
  // Seen in Fall and now Spring.
  assert.equal(byName['West Bldg W101'].firstSeenTerm, FALL);
  assert.equal(byName['West Bldg W101'].lastSeenTerm, SPRING);
  // New room first seen this run.
  assert.equal(byName['West Bldg W103'].firstSeenTerm, SPRING);
  assert.equal(byName['West Bldg W103'].lastSeenTerm, SPRING);
  assert.equal(byName['West Bldg W103'].floor, 1);
  assert.equal(byName['West Bldg W103'].normalizedRoomName, 'west-bldg-w103');
  // A room with no classes in the new data is untouched.
  assert.deepEqual(byName['Baker BTB101'], existing.rooms.find((r) => r.room === 'Baker BTB101'));
  assert.equal(merged.summary.totalRooms, merged.rooms.length);
});

test('lastSeenTerm never moves backward when an older term is re-scraped', () => {
  const rooms = [fakeRoom('West Bldg W101', 'West Building', 1,
    { firstSeenTerm: FALL, lastSeenTerm: SPRING })];
  const sections = [fakeSection(FALL, '1', 'West Bldg W101', '08/28/2026 - 12/21/2026', TIME)];
  const [room] = buildRoomInventory(sections, rooms);
  assert.equal(room.firstSeenTerm, FALL);
  assert.equal(room.lastSeenTerm, SPRING);
});

test('first and last seen are the earliest and latest term of a new room', () => {
  const sections = [
    fakeSection(SPRING, '2', 'Silberman 201', '01/27/2027 - 05/24/2027', TIME),
    fakeSection(FALL, '1', 'Silberman 201', '08/28/2026 - 12/21/2026', TIME),
    fakeSection(WINTER, '3', 'Silberman 201', '01/04/2027 - 01/25/2027', TIME),
  ];
  const [room] = buildRoomInventory(sections, []);
  assert.deepEqual(room, {
    room: 'Silberman 201',
    building: 'Silberman',
    floor: 2,
    normalizedRoomName: 'silberman-201',
    firstSeenTerm: FALL,
    lastSeenTerm: SPRING,
  });
});

test('old sourceTerm rooms are converted to first and last seen', () => {
  const [room] = buildRoomInventory([], [{
    room: 'Baker BTB220', building: 'Baker Building', floor: 2,
    normalizedRoomName: 'baker-btb220', sourceTerm: FALL,
  }]);
  assert.equal(room.firstSeenTerm, FALL);
  assert.equal(room.lastSeenTerm, FALL);
  assert.equal('sourceTerm' in room, false);
});

test('output is sorted and does not depend on the order of the input', () => {
  const existing = fakeData();
  const run = (rooms, scraped) => mergeRefresh({
    existing: { ...existing, rooms },
    scraped,
    drop: [],
  });
  const scraped = [
    scrapedTerm(SUMMER, existing.sections.filter((item) => item.term === SUMMER)),
    scrapedTerm(WINTER, existing.sections.filter((item) => item.term === WINTER)),
  ];
  const first = run(existing.rooms, scraped);
  const second = run([...existing.rooms].reverse(), [...scraped].reverse());
  assert.deepEqual(first, second);
  assert.deepEqual(first.summary.terms.map((item) => item.term), [FALL, WINTER, SPRING, SUMMER]);
  const termOrder = first.sections.map((item) => item.term);
  assert.deepEqual(termOrder, [...termOrder].sort((a, b) => [FALL, WINTER, SPRING, SUMMER]
    .indexOf(a) - [FALL, WINTER, SPRING, SUMMER].indexOf(b)));
  const buildings = first.rooms.map((item) => item.building);
  assert.deepEqual(buildings, [...buildings].sort());
});

test('merging into nothing builds the first dataset', () => {
  const merged = mergeRefresh({
    existing: null,
    scraped: [scrapedTerm(SPRING, springSections())],
  });
  assert.equal(merged.summary.institution, 'Hunter College');
  assert.equal(merged.summary.institutionCode, 'HTR01');
  assert.equal(merged.sections.length, 2);
  assert.equal(merged.rooms.length, 2);
  assert.deepEqual(merged.report.added, [SPRING]);
});
