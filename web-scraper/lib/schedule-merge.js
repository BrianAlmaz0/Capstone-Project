import { parseMeetingDates } from './schedule-model.js';
import { compareTerms } from './term-plan.js';

const INSTITUTION = { institution: 'Hunter College', institutionCode: 'HTR01' };

// Earliest meeting start and latest meeting end of a term's sections, as YYYY-MM-DD.
export function termDateRange(sections) {
  let startDate = null;
  let endDate = null;
  for (const section of sections) {
    const dates = parseMeetingDates(section.meetingDates);
    if (!startDate || dates.startDate < startDate) startDate = dates.startDate;
    if (!endDate || dates.endDate > endDate) endDate = dates.endDate;
  }
  return { startDate, endDate };
}

// scraped: { term, sections, scrapedAt, complete, failedSubjects, totalSubjectsAttempted,
//            totalSubjectsSuccessful } for one term, as the scraper reports it.
export function toSummaryEntry(scraped, sections) {
  const { startDate, endDate } = termDateRange(sections);
  return {
    term: scraped.term,
    scrapedAt: scraped.scrapedAt,
    complete: true,
    failedSubjects: [],
    totalSubjectsAttempted: scraped.totalSubjectsAttempted,
    totalSubjectsSuccessful: scraped.totalSubjectsSuccessful,
    totalSectionsParsed: sections.length,
    startDate,
    endDate,
  };
}

// Combines the existing data with a refresh. Pure: no files, no browser.
//   existing: { sections, rooms, summary }  (may be empty on a first run)
//   scraped:  one result per term the run tried to scrape (see toSummaryEntry)
//   drop:     terms to remove
// A scraped term that is incomplete or failed keeps its previous sections and summary entry,
// and is listed in `failures`. Rooms are never removed.
export function mergeRefresh({ existing, scraped, drop = [] }) {
  const oldSections = existing?.sections || [];
  const oldTerms = existing?.summary?.terms || [];
  const failures = [];
  const replaced = new Map();

  for (const result of scraped) {
    const sections = (result.sections || []).map(({ term: _old, ...item }) => ({
      term: result.term,
      ...item,
    }));
    const usable = result.complete === true
      && (result.failedSubjects || []).length === 0
      && sections.length > 0;
    if (usable) {
      replaced.set(result.term, { entry: toSummaryEntry(result, sections), sections });
    } else {
      failures.push({
        term: result.term,
        reason: result.fatalError
          || (result.failedSubjects?.length
            ? `${result.failedSubjects.length} subject(s) failed`
            : result.complete === true ? 'no sections were found' : 'the scrape was incomplete'),
      });
    }
  }

  const dropped = new Set(drop.filter((term) => !replaced.has(term)));
  const keptSections = oldSections.filter(
    (section) => !dropped.has(section.term) && !replaced.has(section.term),
  );
  const keptTerms = oldTerms.filter((item) => !dropped.has(item.term) && !replaced.has(item.term));

  const sections = [
    ...keptSections,
    ...[...replaced.values()].flatMap((item) => item.sections),
  ];
  // Stable sort: terms in calendar order, each term keeps its own scrape order.
  sections.sort((a, b) => compareTerms(a.term, b.term));
  const terms = [...keptTerms, ...[...replaced.values()].map((item) => item.entry)]
    .sort((a, b) => compareTerms(a.term, b.term));

  const rooms = buildRoomInventory(sections, existing?.rooms || []);
  const summary = {
    institution: existing?.summary?.institution || INSTITUTION.institution,
    institutionCode: existing?.summary?.institutionCode || INSTITUTION.institutionCode,
    totalRooms: rooms.length,
    terms,
  };

  const oldNames = new Set(oldTerms.map((item) => item.term));
  return {
    sections,
    rooms,
    summary,
    failures,
    report: {
      added: [...replaced.keys()].filter((term) => !oldNames.has(term)).sort(compareTerms),
      updated: [...replaced.keys()].filter((term) => oldNames.has(term)).sort(compareTerms),
      dropped: [...dropped].filter((term) => oldNames.has(term)).sort(compareTerms),
    },
  };
}

// Keeps every existing room and adds rooms seen in the sections. firstSeenTerm is set once;
// lastSeenTerm moves forward to the latest term in which the room has classes.
export function buildRoomInventory(sections, existingRooms = []) {
  const seen = new Map();
  for (const section of sections) {
    const name = section.room.trim();
    const entry = seen.get(name) || { first: section.term, last: section.term };
    if (compareTerms(section.term, entry.first) < 0) entry.first = section.term;
    if (compareTerms(section.term, entry.last) > 0) entry.last = section.term;
    seen.set(name, entry);
  }

  const rooms = new Map();
  for (const old of existingRooms) {
    const { sourceTerm, ...rest } = old;
    const first = rest.firstSeenTerm || sourceTerm || null;
    let last = rest.lastSeenTerm || sourceTerm || null;
    const found = seen.get(rest.room);
    if (found && (!last || compareTerms(found.last, last) > 0)) last = found.last;
    rooms.set(rest.room, {
      room: rest.room,
      building: rest.building,
      floor: rest.floor,
      normalizedRoomName: rest.normalizedRoomName,
      firstSeenTerm: first || found?.first || null,
      lastSeenTerm: last || found?.last || null,
    });
  }

  for (const [name, found] of seen) {
    if (rooms.has(name)) continue;
    const building = buildingFor(name);
    if (!building) continue;
    rooms.set(name, {
      room: name,
      building,
      floor: floorFor(name.split(/\s+/).at(-1), building),
      normalizedRoomName: name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, ''),
      firstSeenTerm: found.first,
      lastSeenTerm: found.last,
    });
  }

  return [...rooms.values()].sort(
    (left, right) =>
      left.building.localeCompare(right.building)
      || left.room.localeCompare(right.room, undefined, { numeric: true }),
  );
}

export function buildingFor(room) {
  if (/^North\s+Bldg/i.test(room)) return 'North Building';
  if (/^West\s+Bldg/i.test(room)) return 'West Building';
  if (/^East\s+Bldg/i.test(room)) return 'East Building';
  if (/^ThomHunter/i.test(room)) return 'Thomas Hunter Hall';
  if (/^Baker/i.test(room)) return 'Baker Building';
  if (/^Silberman/i.test(room)) return 'Silberman';
  if (/^Roosevelt/i.test(room)) return 'Roosevelt House';
  return null;
}

export function floorFor(roomNumber, building) {
  const value = roomNumber.trim();
  if (/^C/i.test(value)) return 'C';
  if (building === 'West Building' && (/^WB\d/i.test(value) || /^B\d/i.test(value))) return 'B';
  if (building === 'East Building' && /^B[12]$/i.test(value)) return 'B';
  const digits = value.match(/\d+/)?.[0];
  if (!digits) return 1;
  return Number(digits.length <= 3 ? digits[0] : digits.slice(0, 2)) || 1;
}
