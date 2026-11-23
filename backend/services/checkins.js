import { CLOSE_MINUTES, OPEN_MINUTES, minutesFromTime, newYorkParts } from './new-york-time.js';

export function checkinWindow(engine, roomId, now = new Date()) {
  const parts = newYorkParts(now);
  const time = `${parts.hour}:${parts.minute}`;
  const date = `${parts.year}-${parts.month}-${parts.day}`;
  const schedule = engine.getRoomSchedule({ roomId, date, time });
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

// The update pipeline for PUT /mine. The database decides atomically whether this is a new stay
// or an extension: the log id is kept only when the stay is still live in the same room and
// already has one. Otherwise (new, expired, other room, or from before the log) it gets
// newLogId. Plain $set would not do, since it can't read the existing document.
export function checkinUpdate(roomId, now, endsAt, newLogId) {
  const isExtension = {
    $and: [
      { $eq: ['$roomId', { $literal: roomId }] },
      { $gt: ['$endsAt', now] },
      { $ne: [{ $ifNull: ['$logId', null] }, null] },
    ],
  };
  return [{
    $set: {
      logId: { $cond: [isExtension, '$logId', newLogId] },
      roomId: { $literal: roomId },
      endsAt,
      startedAt: now,
    },
  }];
}
