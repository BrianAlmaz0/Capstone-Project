export const TIME_ZONE = 'America/New_York';
// The app's opening hours, used by search, check-ins and plans.
export const OPEN_MINUTES = 7 * 60;
export const CLOSE_MINUTES = 23 * 60;

export function newYorkParts(date = new Date()) {
  return Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: TIME_ZONE,
    year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'long',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(date).map(({ type, value }) => [type, value]));
}

export function minutesFromTime(time) {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
}
