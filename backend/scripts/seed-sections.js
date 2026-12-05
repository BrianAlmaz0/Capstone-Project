/*Loads the scraper's class schedule into the `sections` collection.
  Usage: npm run seed:sections   (run npm run seed:rooms first)

  What it does:
   1. Reads web-scraper/data/hunter-all-subjects-schedule.json and the terms in
      scrape-summary.json, and converts each record to a section document with its dates and
      times parsed. The file can hold several terms.
   2. Looks up each section's room in the `rooms` collection and stops if any room is missing.
   3. Replaces the sections of each term in the file, one transaction per term, so readers never
      see a term half done. Terms that are not in the file are left alone.
   4. Creates the indexes on the `sections` collection.
*/

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MongoClient } from 'mongodb';

// Settings

// The scraper's output, committed in web-scraper/data/
const SCHEDULE_FILE = new URL('../../web-scraper/data/hunter-all-subjects-schedule.json', import.meta.url);
const SUMMARY_FILE = new URL('../../web-scraper/data/scrape-summary.json', import.meta.url);

// The only instruction modes a section is allowed to have (online sections are filtered out by the scraper)
const INSTRUCTION_MODES = new Set(['In Person', 'Hybrid Synchronous', 'Hybrid Asynchronous', 'HyFlex']);

// "08/28/2026 - 12/21/2026"
const MEETING_DATES_RE = /^(\d{2})\/(\d{2})\/(\d{4}) - (\d{2})\/(\d{2})\/(\d{4})$/;
// "MoWe 5:30PM - 6:45PM"
const DAYS_AND_TIMES_RE = /^((?:Mo|Tu|We|Th|Fr|Sa|Su)+) (\d{1,2}:\d{2}[AP]M) - (\d{1,2}:\d{2}[AP]M)$/;
// "5:30PM"
const TIME_RE = /^(\d{1,2}):(\d{2})([AP]M)$/;

async function main() {
  const sectionsByTerm = loadSectionsFromFile();

  const client = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
  await client.connect();

  try {
    const db = client.db();
    const collection = db.collection('sections');

    const allSections = [...sectionsByTerm.values()].flat();
    const canContinue = await addRoomIds(db.collection('rooms'), allSections);
    if (!canContinue) return;

    const results = await saveAllTerms(client, collection, sectionsByTerm);
    await createIndexes(collection);
    for (const { term, sections, counts } of results) {
      console.log(
        `Sections (${term}): ${sections} in file, ${counts.removed} old removed, ` +
          `${counts.added} added`,
      );
    }
  } finally {
    await client.close();
  }
}

// Step 1: read and convert the scraper's data

function loadSectionsFromFile() {
  const summary = JSON.parse(readFileSync(SUMMARY_FILE, 'utf8'));
  const records = JSON.parse(readFileSync(SCHEDULE_FILE, 'utf8'));
  return buildSectionsByTerm(records, summary);
}

// Groups the records by term: Map of term -> section documents, in the summary's order.
// Throws if a term is incomplete or a record belongs to a term the summary does not list.
export function buildSectionsByTerm(records, summary) {
  if (!Array.isArray(summary?.terms) || summary.terms.length === 0) {
    throw new Error('scrape-summary.json has no terms');
  }
  const byTerm = new Map();
  for (const entry of summary.terms) {
    if (typeof entry.term !== 'string' || !entry.term) {
      throw new Error('scrape-summary.json has a term without a name');
    }
    if (entry.complete !== true) {
      throw new Error(`scrape-summary.json says ${entry.term} is not complete. Not loading it.`);
    }
    byTerm.set(entry.term, []);
  }
  for (const record of records) {
    const sections = byTerm.get(record.term);
    if (!sections) {
      throw new Error(
        `Section ${record.classNumber} has a term that is not in the summary: ${record.term}`,
      );
    }
    sections.push(toSection(record));
  }
  return byTerm;
}

// Converts one scraper record into a section document (roomId is added in step 2).
// Throws on anything unexpected rather than storing bad data.
export function toSection(record) {
  const {
    term, subjectCode, subjectName, classNumber, section, courseTopic, instructionMode, instructor,
    room,
  } = record;
  const where = `${subjectCode} ${section} (${room})`;

  if (typeof term !== 'string' || !term) throw new Error(`Bad term for ${where}`);

  for (const [field, value] of Object.entries({ subjectCode, subjectName, section, courseTopic, room })) {
    if (typeof value !== 'string' || !value) {
      throw new Error(`Bad ${field} for ${where}: ${JSON.stringify(value)}`);
    }
  }
  if (classNumber !== null && (typeof classNumber !== 'string' || !classNumber)) {
    throw new Error(`Bad classNumber for ${where}: ${JSON.stringify(classNumber)}`);
  }
  if (!INSTRUCTION_MODES.has(instructionMode)) {
    throw new Error(`Unknown instructionMode for ${where}: ${instructionMode}`);
  }
  if (!Array.isArray(instructor) || !instructor.every((name) => typeof name === 'string' && name)) {
    throw new Error(`Bad instructor for ${where}: ${JSON.stringify(instructor)}`);
  }
  if (!Array.isArray(record.daysAndTimes) || record.daysAndTimes.length === 0) {
    throw new Error(`No daysAndTimes for ${where}`);
  }

  const { startDate, endDate } = parseMeetingDates(record.meetingDates, where);

  return {
    term,
    subjectCode,
    subjectName,
    classNumber,
    section,
    courseTopic,
    instructionMode,
    instructors: instructor,
    room,
    meetingDates: record.meetingDates,
    startDate,
    endDate,
    daysAndTimes: record.daysAndTimes,
    meetings: record.daysAndTimes.map((entry) => parseMeeting(entry, where)),
  };
}

// "08/28/2026 - 12/21/2026" -> { startDate: '2026-08-28', endDate: '2026-12-21' }
// The dates stay as YYYY-MM-DD strings (New York dates), so they compare correctly as strings.
function parseMeetingDates(meetingDates, where) {
  const match = MEETING_DATES_RE.exec(meetingDates);
  if (!match) throw new Error(`Bad meetingDates for ${where}: ${JSON.stringify(meetingDates)}`);

  const [, startMonth, startDay, startYear, endMonth, endDay, endYear] = match;
  const startDate = `${startYear}-${startMonth}-${startDay}`;
  const endDate = `${endYear}-${endMonth}-${endDay}`;
  if (startDate > endDate) throw new Error(`meetingDates end before they start for ${where}`);

  return { startDate, endDate };
}

// "MoWe 5:30PM - 6:45PM" -> { days: ['Mo', 'We'], startMinutes: 1050, endMinutes: 1125 }
function parseMeeting(entry, where) {
  const match = DAYS_AND_TIMES_RE.exec(entry);
  if (!match) throw new Error(`Bad daysAndTimes for ${where}: ${JSON.stringify(entry)}`);

  const [, days, start, end] = match;
  const meeting = {
    days: days.match(/../g),
    startMinutes: toMinutes(start, where),
    endMinutes: toMinutes(end, where),
  };
  if (meeting.startMinutes >= meeting.endMinutes) {
    throw new Error(`Meeting ends before it starts for ${where}: ${entry}`);
  }
  return meeting;
}

// "5:30PM" -> 1050 (minutes after midnight). 12:xxAM is just after midnight, 12:xxPM just after noon.
function toMinutes(time, where) {
  const [, hourText, minuteText, amPm] = TIME_RE.exec(time);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  if (hour < 1 || hour > 12 || minute > 59) throw new Error(`Bad time for ${where}: ${time}`);

  const hour24 = (hour % 12) + (amPm === 'PM' ? 12 : 0);
  return hour24 * 60 + minute;
}

// Step 2: link each section to its room

// Returns true if the seed can continue, false if it should stop.
export async function addRoomIds(roomsCollection, sections) {
  const rooms = await roomsCollection.find({}, { projection: { room: 1 } }).toArray();
  const roomIdByName = new Map(rooms.map((room) => [room.room, room._id]));

  const missing = new Set();
  for (const section of sections) {
    section.roomId = roomIdByName.get(section.room);
    if (!section.roomId) missing.add(section.room);
  }

  if (missing.size > 0) {
    console.error(`${missing.size} room(s) used by sections are not in the rooms collection:`);
    for (const room of missing) console.error(' ', room);
    console.error('Run npm run seed:rooms first. Nothing was changed.');
    process.exitCode = 1;
    return false;
  }
  return true;
}

// Step 3: write the sections

// Replaces each term in the map, one transaction per term. Other terms are not touched.
export async function saveAllTerms(client, collection, sectionsByTerm) {
  const results = [];
  for (const [term, sections] of sectionsByTerm) {
    const counts = await saveSections(client, collection, term, sections);
    results.push({ term, sections: sections.length, counts });
  }
  return results;
}

// Deletes the term's old sections and inserts the new ones together, so a failure changes nothing.
export async function saveSections(client, collection, term, sections) {
  const session = client.startSession();
  try {
    return await session.withTransaction(async () => {
      const removed = await collection.deleteMany({ term }, { session });
      const added = sections.length
        ? await collection.insertMany(sections, { session })
        : { insertedCount: 0 };
      return { removed: removed.deletedCount, added: added.insertedCount };
    });
  } finally {
    await session.endSession();
  }
}

export async function createIndexes(collection) {
  // Finding the sections in a room on a given day (availability)
  await collection.createIndex({ roomId: 1, 'meetings.days': 1 });
  // Replacing one term's sections on a reseed
  await collection.createIndex({ term: 1 });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
