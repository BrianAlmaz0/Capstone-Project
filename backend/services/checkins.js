import { CLOSE_MINUTES, OPEN_MINUTES, minutesFromTime, newYorkParts } from './new-york-time.js';

export function checkinWindow(engine, roomId, now = new Date()) {
  const parts = newYorkParts(now);
  const time = `${parts.hour}:${parts.minute}`;
  const schedule = engine.getRoomSchedule({ roomId, day: parts.weekday, time });
  const minutes = Number(parts.hour) * 60 + Number(parts.minute);
  const next = schedule.classes.find((item) => item.state === 'upcoming');
  const nextClassMinutes = next
    ? minutesFromTime(next.startTime)
    : null;
  const nextMinutes = nextClassMinutes ?? CLOSE_MINUTES;
  const isClosed = minutes < OPEN_MINUTES || minutes >= CLOSE_MINUTES;
  // Stop at closing time, like planned sessions, so a stay never runs past opening hours.
  const minutesLeft = Math.floor(nextMinutes - minutes - Number(parts.second) / 60);
  const maxMinutes = schedule.isOccupied || isClosed ? 0 : Math.max(0, Math.min(180, minutesLeft));
  return { maxMinutes, nextClass: next || null, isOccupied: schedule.isOccupied, isClosed };
}

export function validateDuration(value, maxMinutes) {
  if (!Number.isInteger(value) || value < 1 || value > maxMinutes) {
    const error = new Error(`Choose a whole number of minutes between 1 and ${maxMinutes}.`);
    error.code = 'INVALID_DURATION';
    throw error;
  }
}
