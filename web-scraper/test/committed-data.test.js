// Checks the schedule data committed in data/. The data changes with every refresh (terms are
// added and dropped, rooms are added), so these tests check rules that every refresh keeps, not
// exact counts. Each rule also runs on a simulated refresh, to show it survives one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createAvailabilityEngine } from '../lib/availability-engine.js';
import { checkRefresh } from '../lib/refresh-check.js';
import { addDays } from '../lib/schedule-model.js';
import { mergeRefresh, termDateRange } from '../lib/schedule-merge.js';
import { compareTerms, parseTerm } from '../lib/term-plan.js';
import { fakeSection } from './fixtures/fake-terms.js';

const readJson = (file) => JSON.parse(readFileSync(new URL(`../data/${file}`, import.meta.url), 'utf8'));
const committed = {
  sections: readJson('hunter-all-subjects-schedule.json'),
  rooms: readJson('hunter-room-inventory.json'),
  summary: readJson('scrape-summary.json'),
};

// The October 2026 scrape had 218 rooms. Rooms are never removed, so there are never fewer.
const ORIGINAL_ROOM_COUNT = 218;

// The committed data plus a fake term after its latest one, with a room it has never seen
function simulatedRefresh() {
  const latest = committed.summary.terms.map((item) => item.term).sort(compareTerms).at(-1);
  const { year } = parseTerm(latest);
  const term = `${year + 1} Spring Term`;
  const time = ['MoWe 10:00AM - 11:15AM'];
  const sections = [
    fakeSection(term, '90001', committed.rooms[0].room, `01/27/${year + 1} - 05/24/${year + 1}`, time),
    fakeSection(term, '90002', 'West Bldg W999', `01/27/${year + 1} - 05/24/${year + 1}`, time),
  ];
  const merged = mergeRefresh({
    existing: committed,
    scraped: [{
      term,
      sections,
      scrapedAt: '2026-12-14T00:00:00.000Z',
      complete: true,
      failedSubjects: [],
      totalSubjectsAttempted: 1,
      totalSubjectsSuccessful: 1,
    }],
  });
  return { sections: merged.sections, rooms: merged.rooms, summary: merged.summary };
}

const datasets = [
  ['committed data', () => committed],
  ['a simulated refresh of it', simulatedRefresh],
];

for (const [name, load] of datasets) {
  test(`${name}: the summary lists each term once, in calendar order, with true counts and dates`, () => {
    const { sections, rooms, summary } = load();
    const names = summary.terms.map((item) => item.term);
    assert.ok(names.length > 0);
    assert.equal(new Set(names).size, names.length);
    assert.deepEqual(names, [...names].sort(compareTerms));
    assert.equal('term' in summary, false);
    assert.equal(summary.totalRooms, rooms.length);

    for (const entry of summary.terms) {
      const own = sections.filter((item) => item.term === entry.term);
      assert.ok(parseTerm(entry.term), `${entry.term} is a term label`);
      assert.equal(entry.complete, true, `${entry.term} is complete`);
      assert.deepEqual(entry.failedSubjects, [], `${entry.term} has no failed subjects`);
      assert.ok(own.length > 0, `${entry.term} has sections`);
      assert.equal(entry.totalSectionsParsed, own.length, `${entry.term} section count`);
      assert.deepEqual(
        { startDate: entry.startDate, endDate: entry.endDate },
        termDateRange(own),
        `${entry.term} dates come from its sections`,
      );
    }
  });

  test(`${name}: every section belongs to a listed term and uses a listed room`, () => {
    const { sections, rooms, summary } = load();
    const terms = new Set(summary.terms.map((item) => item.term));
    const roomNames = new Set(rooms.map((item) => item.room));
    for (const section of sections) {
      assert.ok(terms.has(section.term), `${section.classNumber} has a listed term`);
      assert.ok(roomNames.has(section.room), `${section.room} is in the room list`);
    }
  });

  test(`${name}: rooms are unique and their first and last seen terms fit their classes`, () => {
    const { sections, rooms } = load();
    assert.ok(rooms.length >= ORIGINAL_ROOM_COUNT, 'rooms are never removed');
    assert.equal(new Set(rooms.map((item) => item.room)).size, rooms.length);
    assert.equal(new Set(rooms.map((item) => item.normalizedRoomName)).size, rooms.length);

    for (const room of rooms) {
      assert.equal('sourceTerm' in room, false, `${room.room} has no sourceTerm`);
      assert.ok(parseTerm(room.firstSeenTerm), `${room.room} firstSeenTerm`);
      assert.ok(parseTerm(room.lastSeenTerm), `${room.room} lastSeenTerm`);
      assert.ok(compareTerms(room.firstSeenTerm, room.lastSeenTerm) <= 0, `${room.room} order`);

      // Terms are dropped once they end, but a room keeps the terms it was seen in
      const terms = sections.filter((item) => item.room === room.room).map((item) => item.term);
      for (const term of terms) {
        assert.ok(compareTerms(room.firstSeenTerm, term) <= 0, `${room.room} first seen by ${term}`);
        assert.ok(compareTerms(term, room.lastSeenTerm) <= 0, `${room.room} last seen in ${term}`);
      }
    }
  });

  test(`${name}: loads in the engine with every section and room`, () => {
    const { sections, rooms, summary } = load();
    const engine = createAvailabilityEngine({ sections, rooms, summary }, {
      today: summary.terms[0].startDate,
    });
    const metadata = engine.getMetadata();
    assert.equal(metadata.totalSections, sections.length);
    assert.equal(metadata.totalRooms, rooms.length);
    // Terms can overlap (winter classes inside Spring), so any listed term may be the current one
    assert.ok(summary.terms.some((item) => item.term === metadata.term));
    assert.deepEqual(metadata.terms.map((item) => item.term), summary.terms.map((item) => item.term));
    // A room from the first scrape is still there
    assert.equal(engine.hasRoom('west-bldg-w503'), true);
  });

  test(`${name}: after the last term ends every room is free`, () => {
    const { sections, rooms, summary } = load();
    const lastEnd = summary.terms.map((item) => item.endDate).sort().at(-1);
    const engine = createAvailabilityEngine({ sections, rooms, summary }, { today: lastEnd });
    const results = engine.findAvailableRooms({ date: addDays(lastEnd, 7), time: '12:00' });
    assert.equal(results.length, rooms.length);
  });

  test(`${name}: passes the safety check against itself`, () => {
    const data = load();
    assert.equal(checkRefresh({ before: data, after: data }).ok, true);
  });
}

test('the simulated refresh really changed the data', () => {
  const refreshed = simulatedRefresh();
  assert.equal(refreshed.summary.terms.length, committed.summary.terms.length + 1);
  assert.equal(refreshed.sections.length, committed.sections.length + 2);
  assert.equal(refreshed.rooms.length, committed.rooms.length + 1);
  assert.equal(checkRefresh({ before: committed, after: refreshed }).ok, true);
});
