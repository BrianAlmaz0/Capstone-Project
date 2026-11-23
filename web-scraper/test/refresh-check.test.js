import test from 'node:test';
import assert from 'node:assert/strict';
import { checkRefresh } from '../lib/refresh-check.js';
import { mergeRefresh } from '../lib/schedule-merge.js';
import { FALL, SPRING, WINTER, fakeData, fakeSection } from './fixtures/fake-terms.js';

const TIME = ['MoTuWeThFr 10:00AM - 11:00AM'];

// A copy of the fake data with `count` Fall sections (all in one room), counts kept consistent.
function withFallSections(count) {
  const data = fakeData();
  const others = data.sections.filter((item) => item.term !== FALL);
  const fall = Array.from({ length: count }, (_, index) => fakeSection(
    FALL, String(5000 + index), 'West Bldg W101', '08/28/2026 - 12/21/2026', TIME,
  ));
  data.sections = [...fall, ...others];
  data.summary.terms.find((item) => item.term === FALL).totalSectionsParsed = count;
  return data;
}

test('passes when nothing is wrong and prints a summary', () => {
  const before = withFallSections(10);
  const after = withFallSections(9);
  const result = checkRefresh({ before, after });
  assert.equal(result.ok, true);
  assert.deepEqual(result.failures, []);
  assert.match(result.summary, /Safety check passed/);
  assert.match(result.summary, /\| 2026 Fall Term \| updated \| 10 \| 9 \| -1 \|/);
  assert.match(result.summary, /\| 2027 Winter Term \| unchanged counts \| 1 \| 1 \| 0 \|/);
  assert.match(result.summary, /No new rooms/);
});

test('a drop of exactly 30 percent is allowed, more is not', () => {
  assert.equal(checkRefresh({ before: withFallSections(10), after: withFallSections(7) }).ok, true);
  const result = checkRefresh({ before: withFallSections(10), after: withFallSections(6) });
  assert.equal(result.ok, false);
  assert.match(result.failures[0], /2026 Fall Term dropped from 10 to 6/);
  assert.match(result.summary, /Safety check failed/);
});

test('the drop rule only compares the same term', () => {
  const before = fakeData();
  // Dropping the whole Winter term is not a section drop for Winter; dropping Fall to Winter
  // counts would be. Here Fall grows and Winter is gone.
  const merged = mergeRefresh({ existing: before, scraped: [], drop: [WINTER] });
  const result = checkRefresh({ before, after: merged });
  assert.equal(result.ok, true);
  assert.match(result.summary, /\| 2027 Winter Term \| dropped \| 1 \| 0 \| -1 \|/);
});

test('fails when a scraped term is incomplete or has failed subjects', () => {
  const incomplete = fakeData();
  incomplete.summary.terms[1].complete = false;
  let result = checkRefresh({ before: fakeData(), after: incomplete });
  assert.equal(result.ok, false);
  assert.ok(result.failures.some((item) => item.includes(`${WINTER} is marked incomplete`)));

  const failed = fakeData();
  failed.summary.terms[2].failedSubjects = [{ value: 'ENG', label: 'English', error: 'x' }];
  result = checkRefresh({ before: fakeData(), after: failed });
  assert.equal(result.ok, false);
  assert.ok(result.failures.some((item) => item.includes(`${SPRING} has 1 failed subject`)));
});

test('fails when a room disappears from the inventory', () => {
  const after = fakeData();
  after.rooms = after.rooms.filter((item) => item.room !== 'Baker BTB101');
  after.summary.totalRooms = after.rooms.length;
  const result = checkRefresh({ before: fakeData(), after });
  assert.equal(result.ok, false);
  assert.ok(result.failures.includes('Room Baker BTB101 disappeared from the inventory.'));
});

test('fails when a section references a room missing from the inventory', () => {
  const after = fakeData();
  after.rooms = after.rooms.filter((item) => item.room !== 'North Bldg 201');
  after.summary.totalRooms = after.rooms.length;
  const result = checkRefresh({ before: null, after });
  assert.equal(result.ok, false);
  assert.ok(result.failures.some((item) => item.includes('North Bldg 201, which is not')));
});

test('fails when the data would not load in the engine', () => {
  const after = fakeData();
  after.summary.totalRooms = 99;
  const result = checkRefresh({ before: null, after });
  assert.equal(result.ok, false);
  assert.ok(result.failures.some((item) => item.includes('does not load')));
});

test('lists terms added and new rooms, and works without a previous version', () => {
  const before = fakeData();
  before.sections = before.sections.filter((item) => item.term === FALL);
  before.summary.terms = before.summary.terms.slice(0, 1);
  before.rooms = before.rooms.filter((item) => item.room !== 'West Bldg W102');
  before.summary.totalRooms = before.rooms.length;
  const result = checkRefresh({ before, after: fakeData() });
  assert.equal(result.ok, true);
  assert.match(result.summary, /\| 2027 Spring Term \| added \| 0 \| 1 \| \+1 \|/);
  assert.match(result.summary, /New rooms \(1\): West Bldg W102/);
  assert.match(result.summary, /Rooms: 4 before, 5 after/);

  const first = checkRefresh({ before: null, after: fakeData() });
  assert.equal(first.ok, true);
  assert.match(first.summary, /Fall Term \| added/);
});

test('a refresh that keeps a failed term passes the check', () => {
  const before = fakeData();
  const merged = mergeRefresh({
    existing: before,
    scraped: [{ term: FALL, sections: [], complete: false, failedSubjects: [] }],
  });
  assert.equal(checkRefresh({ before, after: merged }).ok, true);
});
