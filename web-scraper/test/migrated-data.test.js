import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createAvailabilityEngine } from '../lib/availability-engine.js';
import { checkRefresh } from '../lib/refresh-check.js';

const readJson = (file) => JSON.parse(readFileSync(new URL(`../data/${file}`, import.meta.url), 'utf8'));
const data = {
  sections: readJson('hunter-all-subjects-schedule.json'),
  rooms: readJson('hunter-room-inventory.json'),
  summary: readJson('scrape-summary.json'),
};
const FALL = '2026 Fall Term';

test('the committed data keeps its Fall 2026 counts in the multi-term format', () => {
  assert.equal(data.sections.length, 846);
  assert.equal(data.rooms.length, 218);
  assert.equal(data.sections.every((item) => item.term === FALL), true);
  assert.equal(data.summary.totalRooms, 218);
  assert.equal(data.summary.terms.length, 1);
  assert.equal(data.summary.terms[0].term, FALL);
  assert.equal(data.summary.terms[0].totalSectionsParsed, 846);
  assert.equal(data.summary.terms[0].startDate, '2026-08-28');
  assert.equal(data.summary.terms[0].endDate, '2026-12-21');
  assert.equal('term' in data.summary, false);
});

test('rooms use first and last seen terms instead of sourceTerm', () => {
  for (const room of data.rooms) {
    assert.equal(room.firstSeenTerm, FALL);
    assert.equal(room.lastSeenTerm, FALL);
    assert.equal('sourceTerm' in room, false);
  }
});

test('the committed data loads in the engine and reports Fall 2026', () => {
  const engine = createAvailabilityEngine(data, { today: '2026-10-05' });
  const metadata = engine.getMetadata();
  assert.equal(metadata.term, FALL);
  assert.equal(metadata.coverageStartDate, '2026-08-28');
  assert.equal(metadata.coverageEndDate, '2026-12-21');
  assert.equal(metadata.totalSections, 846);
  assert.equal(metadata.totalRooms, 218);
  assert.equal(engine.hasRoom('west-bldg-w503'), true);
});

test('after Fall ends every room is free, because no class is that late', () => {
  const engine = createAvailabilityEngine(data, { today: '2026-12-20' });
  const results = engine.findAvailableRooms({ date: '2027-01-11', time: '12:00' });
  assert.equal(results.length, 218);
  assert.equal(engine.getMetadata().term, FALL);
});

test('the committed data passes the safety check against itself', () => {
  assert.equal(checkRefresh({ before: data, after: data }).ok, true);
});
