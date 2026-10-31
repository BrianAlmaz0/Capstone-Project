export function checkinWindow(engine, roomId, now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York', weekday: 'long', hour: '2-digit', minute: '2-digit',
    second: '2-digit', hourCycle: 'h23',
  }).formatToParts(now).map(({ type, value }) => [type, value]));
  const time = `${parts.hour}:${parts.minute}`;
  const schedule = engine.getRoomSchedule({ roomId, day: parts.weekday, time });
  const minutes = Number(parts.hour) * 60 + Number(parts.minute);
  const next = schedule.classes.find((item) => item.state === 'upcoming');
  const nextMinutes = next ? Number(next.startTime.slice(0, 2)) * 60 + Number(next.startTime.slice(3)) : 1440;
  // Stop at midnight so a stay cannot cross into an unchecked day's schedule.
  const maxMinutes = schedule.isOccupied ? 0 : Math.max(0, Math.min(180,
    Math.floor(nextMinutes - minutes - Number(parts.second) / 60)));
  return { maxMinutes, nextClass: next || null, isOccupied: schedule.isOccupied };
}

export function validateDuration(value, maxMinutes) {
  if (!Number.isInteger(value) || value < 1 || value > maxMinutes) {
    const error = new Error(`Choose a whole number of minutes between 1 and ${maxMinutes}.`);
    error.code = 'INVALID_DURATION';
    throw error;
  }
}
