import { ANONYMOUS_PREFIX } from './account-data.js';
import { toObjectId } from '../utils.js';
import { newYorkParts } from './new-york-time.js';

export const PAGE_SIZE = 50;
const MAX_OFFSET = 10000;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}/;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

// A plain date like 2026-11-16 means midnight in New York, not UTC (which is 7 or 8 PM the
// evening before). Timestamps with a time are used as given.
function parseDate(value) {
  if (!DATE_ONLY.test(value)) return new Date(value);
  const utcMidnight = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(utcMidnight.getTime())) return utcMidnight;
  const p = newYorkParts(utcMidnight);
  const nyAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return new Date(utcMidnight.getTime() - (nyAsUtc - utcMidnight.getTime()));
}

// Reads the query string. Returns { from, to, offset } or { error } when something is invalid.
export function parseHistoryQuery(query = {}) {
  const dates = {};
  for (const key of ['from', 'to']) {
    const value = query[key];
    if (value === undefined) {
      dates[key] = null;
      continue;
    }
    const date = typeof value === 'string' && ISO_DATE.test(value) ? parseDate(value) : null;
    if (!date || !Number.isFinite(date.getTime())) {
      return { error: `Invalid "${key}" date.` };
    }
    dates[key] = date;
  }
  const offset = query.offset ?? '0';
  if (typeof offset !== 'string' || !/^\d+$/.test(offset) || Number(offset) > MAX_OFFSET) {
    return { error: 'Invalid offset.' };
  }
  return { ...dates, offset: Number(offset) };
}

// One room's check-in log, newest first, with each student's name and email.
// Deleted students (anonymized id, or no user any more) come back as student: null.
// The user id is never part of the result.
export async function roomCheckinHistory(db, { roomId, from = null, to = null, offset = 0 }) {
  const filter = { roomId };
  if (from || to) {
    filter.startedAt = {};
    if (from) filter.startedAt.$gte = from;
    if (to) filter.startedAt.$lt = to;
  }
  const rows = await db.collection('checkinLog')
    .find(filter)
    .sort({ startedAt: -1, _id: -1 })
    .skip(offset)
    .limit(PAGE_SIZE + 1)
    .toArray();
  const page = rows.slice(0, PAGE_SIZE);

  const isReal = id => typeof id === 'string' && !id.startsWith(ANONYMOUS_PREFIX);
  const objectIds = [...new Set(page.map(row => row.userId).filter(isReal))]
    .map(toObjectId)
    .filter(Boolean);
  const users = objectIds.length === 0 ? [] : await db.collection('users')
    .find({ _id: { $in: objectIds } }, { projection: { name: 1, email: 1 } })
    .toArray();
  const byId = new Map(users.map(user => [String(user._id), user]));

  const now = new Date();
  const items = page.map((row) => {
    const user = isReal(row.userId) ? byId.get(row.userId) : undefined;
    return {
      id: String(row._id),
      student: user ? { name: user.name, email: user.email } : null,
      deleted: !user,
      startedAt: row.startedAt,
      endsAt: row.endsAt,
      leftEarlyAt: row.leftEarlyAt ?? null,
      active: !row.leftEarlyAt && row.endsAt > now,
    };
  });
  return { roomId, items, hasMore: rows.length > PAGE_SIZE };
}
