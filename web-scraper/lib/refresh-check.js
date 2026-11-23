import { normalizeScheduleData } from './schedule-model.js';
import { compareTerms } from './term-plan.js';

// A term may lose at most this share of its sections between refreshes.
export const MAX_SECTION_DROP = 0.3;
const MAX_LISTED_ROOMS = 40;

// before: the committed data (or null on a first run); after: the new data.
// Each is { sections, rooms, summary }. Returns { ok, failures, summary }, where summary is
// Markdown for a pull request body.
export function checkRefresh({ before, after }) {
  const failures = [];
  const afterTerms = after.summary?.terms || [];
  const beforeTerms = before?.summary?.terms || [];

  for (const entry of afterTerms) {
    if (entry.complete !== true) failures.push(`${entry.term} is marked incomplete.`);
    if ((entry.failedSubjects || []).length) {
      failures.push(`${entry.term} has ${entry.failedSubjects.length} failed subject(s).`);
    }
  }

  const countsBefore = countByTerm(before?.sections || []);
  const countsAfter = countByTerm(after.sections);
  for (const entry of beforeTerms) {
    const was = countsBefore.get(entry.term) || 0;
    const now = countsAfter.get(entry.term);
    if (now === undefined || was === 0) continue;
    if ((was - now) / was > MAX_SECTION_DROP) {
      failures.push(
        `${entry.term} dropped from ${was} to ${now} sections `
        + `(more than ${MAX_SECTION_DROP * 100}% fewer).`,
      );
    }
  }

  const afterRooms = new Set(after.rooms.map((room) => room.room));
  const missingRooms = (before?.rooms || [])
    .map((room) => room.room)
    .filter((name) => !afterRooms.has(name));
  for (const name of missingRooms) failures.push(`Room ${name} disappeared from the inventory.`);

  const unknownRooms = [...new Set(
    after.sections.map((section) => section.room).filter((name) => !afterRooms.has(name)),
  )];
  for (const name of unknownRooms) {
    failures.push(`A section uses ${name}, which is not in the room inventory.`);
  }

  try {
    normalizeScheduleData(after);
  } catch (error) {
    failures.push(`The data does not load in the availability engine: ${error.message}`);
  }

  return {
    ok: failures.length === 0,
    failures,
    summary: renderSummary({ before, after, countsBefore, countsAfter, failures }),
  };
}

function countByTerm(sections) {
  const counts = new Map();
  for (const section of sections) counts.set(section.term, (counts.get(section.term) || 0) + 1);
  return counts;
}

function renderSummary({ before, after, countsBefore, countsAfter, failures }) {
  const beforeNames = new Set((before?.summary?.terms || []).map((item) => item.term));
  const afterNames = new Set((after.summary?.terms || []).map((item) => item.term));
  const all = [...new Set([...beforeNames, ...afterNames])].sort(compareTerms);
  const lines = ['## Schedule refresh', ''];

  lines.push('| Term | Status | Sections before | Sections after | Change |');
  lines.push('| --- | --- | ---: | ---: | ---: |');
  for (const term of all) {
    const was = countsBefore.get(term) || 0;
    const now = countsAfter.get(term) || 0;
    const status = !beforeNames.has(term) ? 'added'
      : !afterNames.has(term) ? 'dropped'
        : was === now ? 'unchanged counts' : 'updated';
    const change = now - was;
    lines.push(`| ${term} | ${status} | ${was} | ${now} | ${change > 0 ? '+' : ''}${change} |`);
  }

  const beforeRooms = new Set((before?.rooms || []).map((room) => room.room));
  const newRooms = after.rooms.map((room) => room.room).filter((name) => !beforeRooms.has(name));
  lines.push('', `Rooms: ${beforeRooms.size} before, ${after.rooms.length} after.`);
  if (newRooms.length) {
    const shown = newRooms.slice(0, MAX_LISTED_ROOMS).join(', ');
    const more = newRooms.length > MAX_LISTED_ROOMS
      ? `, and ${newRooms.length - MAX_LISTED_ROOMS} more` : '';
    lines.push('', `New rooms (${newRooms.length}): ${shown}${more}`);
  } else {
    lines.push('', 'No new rooms.');
  }

  lines.push('');
  if (failures.length) {
    lines.push('### Safety check failed', '', ...failures.map((item) => `- ${item}`));
  } else {
    lines.push('Safety check passed.');
  }
  return `${lines.join('\n')}\n`;
}
