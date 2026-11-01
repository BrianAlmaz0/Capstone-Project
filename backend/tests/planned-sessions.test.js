import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newYorkLocalToDate, plannedSessionWindow, validatePlannedDuration } from '../services/planned-sessions.js';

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
  validatePlannedDuration(60, 60);
});
