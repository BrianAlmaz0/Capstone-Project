import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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
const inventory = buildRoomInventory(physicalSchedules, sourceSummary.term);

writeJson(path.join(dataDir, 'hunter-all-subjects-schedule.json'), physicalSchedules);
writeJson(path.join(dataDir, 'hunter-room-inventory.json'), inventory);
writeJson(path.join(dataDir, 'scrape-summary.json'), {
  ...sourceSummary,
  sourceTotalSections: schedules.length,
  totalClassesParsed: physicalSchedules.length,
  totalSectionsParsed: physicalSchedules.length,
  totalRooms: inventory.length,
  importedAt: new Date().toISOString(),
  importedFrom: 'original Hunter Study Spaces project',
});

console.log(
  `Imported ${physicalSchedules.length} physical ${sourceSummary.term} sections `
  + `(${schedules.length - physicalSchedules.length} non-room sections excluded)`,
);
console.log(`Derived ${inventory.length} unique physical rooms`);
console.log(`Saved data to ${dataDir}`);

function buildRoomInventory(items, term) {
  const rooms = new Map();
  for (const item of items) {
    const room = item.room.trim();
    if (rooms.has(room)) continue;
    const building = buildingFor(room);
    if (!building) continue;
    const roomNumber = room.split(/\s+/).at(-1);
    rooms.set(room, {
      room,
      building,
      floor: floorFor(roomNumber, building),
      normalizedRoomName: room
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, ''),
      sourceTerm: term,
    });
  }
  return [...rooms.values()].sort(
    (left, right) =>
      left.building.localeCompare(right.building)
      || left.room.localeCompare(right.room, undefined, { numeric: true }),
  );
}

function buildingFor(room) {
  if (/^North\s+Bldg/i.test(room)) return 'North Building';
  if (/^West\s+Bldg/i.test(room)) return 'West Building';
  if (/^East\s+Bldg/i.test(room)) return 'East Building';
  if (/^ThomHunter/i.test(room)) return 'Thomas Hunter Hall';
  if (/^Baker/i.test(room)) return 'Baker Building';
  if (/^Silberman/i.test(room)) return 'Silberman';
  if (/^Roosevelt/i.test(room)) return 'Roosevelt House';
  return null;
}

function floorFor(roomNumber, building) {
  const value = roomNumber.trim();
  if (/^C/i.test(value)) return 'C';
  if (building === 'West Building' && (/^WB\d/i.test(value) || /^B\d/i.test(value))) return 'B';
  if (building === 'East Building' && /^B[12]$/i.test(value)) return 'B';
  const digits = value.match(/\d+/)?.[0];
  if (!digits) return 1;
  return Number(digits.length <= 3 ? digits[0] : digits.slice(0, 2)) || 1;
}

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

function writeJson(file, value) {
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}
