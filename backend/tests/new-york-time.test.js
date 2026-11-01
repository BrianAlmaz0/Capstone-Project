import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CLOSE_MINUTES,
  OPEN_MINUTES,
  minutesFromTime,
  newYorkParts,
} from '../services/new-york-time.js';

test('newYorkParts uses EDT before the fall DST change', () => {
  const parts = newYorkParts(new Date('2026-11-01T04:30:00Z'));
  assert.equal(`${parts.hour}:${parts.minute}`, '00:30');
  assert.equal(parts.day, '01');
});

test('newYorkParts uses EST after the fall DST change', () => {
  const parts = newYorkParts(new Date('2026-11-01T12:30:00Z'));
  assert.equal(`${parts.hour}:${parts.minute}`, '07:30');
  assert.equal(parts.weekday, 'Sunday');
});

test('newYorkParts spans the spring DST change', () => {
  const before = newYorkParts(new Date('2026-03-08T06:59:00Z'));
  const after = newYorkParts(new Date('2026-03-08T07:00:00Z'));
  assert.equal(`${before.hour}:${before.minute}`, '01:59');
  assert.equal(`${after.hour}:${after.minute}`, '03:00');
});

test('minutesFromTime converts HH:MM to minutes', () => {
  assert.equal(minutesFromTime('07:00'), 420);
  assert.equal(minutesFromTime('22:59'), 1379);
});

test('opening hours are 7:00 to 23:00', () => {
  assert.equal(OPEN_MINUTES, 420);
  assert.equal(CLOSE_MINUTES, 1380);
});
