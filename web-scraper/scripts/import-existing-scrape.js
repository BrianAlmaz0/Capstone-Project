import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildingFor, mergeRefresh } from '../lib/schedule-merge.js';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceDir = path.resolve(process.argv[2] || '');

if (!process.argv[2]) {
  throw new Error(
    'Provide the original data directory: npm run data:import -- "/path/to/backend/data"',
  );
}

const sourceScheduleFile = path.join(sourceDir, 'hunter-all-subjects-schedule.json');
const sourceSummaryFile = path.join(sourceDir, 'scrape-summary.json');
const schedules = readJson(sourceScheduleFile);
const sourceSummary = readJson(sourceSummaryFile);

if (!Array.isArray(schedules) || schedules.length === 0) {
  throw new Error('The source schedule is empty or is not a JSON array');
}
if (!sourceSummary.complete || sourceSummary.failedSubjects?.length) {
  throw new Error('The source summary does not describe a complete scrape');
}

const requiredFields = ['subjectCode', 'subjectName', 'meetingDates', 'daysAndTimes', 'room'];
for (const [index, schedule] of schedules.entries()) {
  for (const field of requiredFields) {
    if (!schedule[field] || (Array.isArray(schedule[field]) && schedule[field].length === 0)) {
      throw new Error(`Schedule record ${index} is missing ${field}`);
    }
  }
}

const dataDir = path.join(rootDir, 'data');
mkdirSync(dataDir, { recursive: true });
const physicalSchedules = schedules
  .filter((schedule) => buildingFor(schedule.room))
  .map((schedule) => {
    const { status: _unusedStatus, ...keptSchedule } = schedule;
    return {
      ...keptSchedule,
      instructor: [...new Set(schedule.instructor || [])],
      daysAndTimes: [...new Set(schedule.daysAndTimes)],
    };
  });
const merged = mergeRefresh({
  existing: null,
  scraped: [{
    term: sourceSummary.term,
    sections: physicalSchedules,
    scrapedAt: sourceSummary.scrapedAt,
    complete: true,
    failedSubjects: [],
    totalSubjectsAttempted: sourceSummary.totalSubjectsAttempted,
    totalSubjectsSuccessful: sourceSummary.totalSubjectsSuccessful,
  }],
});
const inventory = merged.rooms;

writeJson(path.join(dataDir, 'hunter-all-subjects-schedule.json'), merged.sections);
writeJson(path.join(dataDir, 'hunter-room-inventory.json'), inventory);
writeJson(path.join(dataDir, 'scrape-summary.json'), merged.summary);

console.log(
  `Imported ${physicalSchedules.length} physical ${sourceSummary.term} sections `
  + `(${schedules.length - physicalSchedules.length} non-room sections excluded)`,
);
console.log(`Derived ${inventory.length} unique physical rooms`);
console.log(`Saved data to ${dataDir}`);

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

function writeJson(file, value) {
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}
