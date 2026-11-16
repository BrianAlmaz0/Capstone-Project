import { CLOSE_MINUTES, OPEN_MINUTES, minutesFromTime, newYorkParts } from './new-york-time.js';

export const MIN_PLANNED_MINUTES = 15;
export const MAX_PLANNED_MINUTES = 180;

function timeFromMinutes(value) {
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
}

export function newYorkLocalToDate(date, time) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) {
    throw sessionError('INVALID_START', 'Choose a valid date and time.');
  }
  const initial = Date.parse(`${date}T${time}:00Z`);
  if (!Number.isFinite(initial)) {
    throw sessionError('INVALID_START', 'Choose a valid date and time.');
  }
  const guess = new Date(initial);
  const parts = newYorkParts(guess);
  const represented = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  );
  const result = new Date(initial - (represented - guess.getTime()));
  const verified = newYorkParts(result);
  const verifiedDate = `${verified.year}-${verified.month}-${verified.day}`;
  const verifiedTime = `${verified.hour}:${verified.minute}`;
  if (verifiedDate !== date || verifiedTime !== time) {
    throw sessionError('INVALID_START', 'That local time does not exist in New York.');
  }
  return result;
}

function assertAllowedPlanDate(date, now) {
  const today = newYorkParts(now);
  const calendarStart = Date.UTC(Number(today.year), Number(today.month) - 1, Number(today.day));
  const allowedDates = new Set(Array.from({ length: 7 }, (_, index) => {
    const item = new Date(calendarStart + index * 86_400_000);
    const month = String(item.getUTCMonth() + 1).padStart(2, '0');
    const day = String(item.getUTCDate()).padStart(2, '0');
    return `${item.getUTCFullYear()}-${month}-${day}`;
  }));
  if (!allowedDates.has(date)) {
    throw sessionError('START_TOO_LATE', 'Choose a time within the next seven calendar days.');
  }
}

export function plannedDayTimeline(engine, roomId, date, now = new Date()) {
  const dayStart = newYorkLocalToDate(date, timeFromMinutes(OPEN_MINUTES));
  assertAllowedPlanDate(date, now);
  const parts = newYorkParts(dayStart);
  const schedule = engine.getRoomSchedule({
    roomId,
    day: parts.weekday,
    time: timeFromMinutes(OPEN_MINUTES),
  });
  return {
    date,
    openTime: timeFromMinutes(OPEN_MINUTES),
    closeTime: timeFromMinutes(CLOSE_MINUTES),
    minDurationMinutes: MIN_PLANNED_MINUTES,
    maxDurationMinutes: MAX_PLANNED_MINUTES,
    classes: schedule.classes.map(({ startTime, endTime }) => ({ startTime, endTime })),
  };
}

export function plannedSessionWindow(engine, roomId, { date, time }, now = new Date()) {
  const startsAt = newYorkLocalToDate(date, time);
  const parts = newYorkParts(startsAt);
  const selectedMinutes = Number(parts.hour) * 60 + Number(parts.minute);
  if (selectedMinutes < OPEN_MINUTES || selectedMinutes >= CLOSE_MINUTES) {
    throw sessionError('OUTSIDE_HOURS', 'Choose a start time from 7:00 AM through 10:59 PM.');
  }
  const earliest = now.getTime() - 60_000;
  if (startsAt.getTime() < earliest) {
    throw sessionError('PAST_START', 'Choose the current time or a future time.');
  }
  assertAllowedPlanDate(date, now);

  const schedule = engine.getRoomSchedule({ roomId, day: parts.weekday, time });
  const next = schedule.classes.find(item => item.state === 'upcoming') || null;
  const nextMinutes = next
    ? minutesFromTime(next.startTime)
    : CLOSE_MINUTES;
  const maxMinutes = schedule.isOccupied
    ? 0
    : Math.max(0, Math.min(
      MAX_PLANNED_MINUTES,
      nextMinutes - selectedMinutes,
      CLOSE_MINUTES - selectedMinutes,
    ));
  return { startsAt, maxMinutes, nextClass: next, isOccupied: schedule.isOccupied };
}

export function validatePlannedDuration(value, maxMinutes) {
  if (maxMinutes < MIN_PLANNED_MINUTES) {
    throw sessionError(
      'WINDOW_TOO_SHORT',
      `Less than ${MIN_PLANNED_MINUTES} minutes are free at this time before the next class. `
        + 'Choose another time.',
    );
  }
  if (!Number.isInteger(value) || value < MIN_PLANNED_MINUTES || value > maxMinutes) {
    throw sessionError(
      'INVALID_DURATION',
      `Choose a duration from ${MIN_PLANNED_MINUTES} to ${maxMinutes} minutes.`,
    );
  }
}

function sessionError(code, message) {
  return Object.assign(new Error(message), { code });
}
