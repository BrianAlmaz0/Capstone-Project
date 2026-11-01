const TIME_ZONE = 'America/New_York';
const OPEN_MINUTES = 7 * 60;
const CLOSE_MINUTES = 23 * 60;

export function newYorkParts(date = new Date()) {
  return Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: TIME_ZONE,
    year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'long',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(date).map(({ type, value }) => [type, value]));
}

export function newYorkLocalToDate(date, time) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) {
    throw sessionError('INVALID_START', 'Choose a valid date and time.');
  }
  const initial = Date.parse(`${date}T${time}:00Z`);
  if (!Number.isFinite(initial)) throw sessionError('INVALID_START', 'Choose a valid date and time.');
  const guess = new Date(initial);
  const parts = newYorkParts(guess);
  const represented = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second));
  const result = new Date(initial - (represented - guess.getTime()));
  const verified = newYorkParts(result);
  if (`${verified.year}-${verified.month}-${verified.day}` !== date || `${verified.hour}:${verified.minute}` !== time) {
    throw sessionError('INVALID_START', 'That local time does not exist in New York.');
  }
  return result;
}

export function plannedSessionWindow(engine, roomId, { date, time }, now = new Date()) {
  const startsAt = newYorkLocalToDate(date, time);
  const parts = newYorkParts(startsAt);
  const selectedMinutes = Number(parts.hour) * 60 + Number(parts.minute);
  if (selectedMinutes < OPEN_MINUTES || selectedMinutes >= CLOSE_MINUTES) {
    throw sessionError('OUTSIDE_HOURS', 'Choose a start time from 7:00 AM through 10:45 PM.');
  }
  const earliest = now.getTime() - 60_000;
  if (startsAt.getTime() < earliest) throw sessionError('PAST_START', 'Choose the current time or a future time.');
  const today = newYorkParts(now);
  const calendarStart = Date.UTC(Number(today.year), Number(today.month) - 1, Number(today.day));
  const allowedDates = new Set(Array.from({ length: 7 }, (_, index) => {
    const item = new Date(calendarStart + index * 86_400_000);
    return `${item.getUTCFullYear()}-${String(item.getUTCMonth() + 1).padStart(2, '0')}-${String(item.getUTCDate()).padStart(2, '0')}`;
  }));
  if (!allowedDates.has(date)) throw sessionError('START_TOO_LATE', 'Choose a time within the next seven calendar days.');

  const schedule = engine.getRoomSchedule({ roomId, day: parts.weekday, time });
  const next = schedule.classes.find(item => item.state === 'upcoming') || null;
  const nextMinutes = next
    ? Number(next.startTime.slice(0, 2)) * 60 + Number(next.startTime.slice(3))
    : CLOSE_MINUTES;
  const maxMinutes = schedule.isOccupied
    ? 0
    : Math.max(0, Math.min(180, nextMinutes - selectedMinutes, CLOSE_MINUTES - selectedMinutes));
  return { startsAt, maxMinutes, nextClass: next, isOccupied: schedule.isOccupied };
}

export function validatePlannedDuration(value, maxMinutes) {
  if (!Number.isInteger(value) || value < 15 || value > maxMinutes) {
    throw sessionError('INVALID_DURATION', `Choose a duration from 15 to ${maxMinutes} minutes.`);
  }
}

function sessionError(code, message) {
  return Object.assign(new Error(message), { code });
}
