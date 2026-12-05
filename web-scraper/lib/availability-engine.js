import {
  AvailabilityError,
  DAY_NAMES,
  assertIsoDate,
  dayCodeForDate,
  formatMinutes,
  newYorkToday,
  nextDateForDay,
  normalizeDay,
  normalizeFloor,
  normalizeScheduleData,
  parse24HourTime,
} from './schedule-model.js';

export { AvailabilityError } from './schedule-model.js';

// options.today is a 'YYYY-MM-DD' string or a function returning one (for tests).
export function createAvailabilityEngine(input, options = {}) {
  const data = normalizeScheduleData(input);
  const getToday = () => {
    const value = typeof options.today === 'function' ? options.today() : options.today;
    return value ? assertIsoDate(value) : newYorkToday();
  };
  const roomById = new Map(data.rooms.map((room) => [room.roomId, room]));
  const blocksByRoomAndDay = buildBlockIndex(data.sections);
  const filterOptions = buildFilterOptions(data.rooms);

  function findAvailableRooms(query) {
    const normalized = validateQuery(query, filterOptions, getToday());
    const results = [];

    for (const room of data.rooms) {
      if (normalized.building && room.building !== normalized.building) continue;
      if (normalized.floor && room.floor !== normalized.floor) continue;

      const blocks = getBlocks(blocksByRoomAndDay, room.roomId, normalized.day, normalized.date);
      const occupied = blocks.some(
        ({ block }) =>
          block.startMinutes <= normalized.timeMinutes
          && normalized.timeMinutes < block.endMinutes,
      );
      if (occupied) continue;

      const next = blocks.find(({ block }) => block.startMinutes > normalized.timeMinutes) || null;
      results.push({
        roomId: room.roomId,
        room: room.room,
        building: room.building,
        floor: room.floor,
        availableForMinutes: next
          ? next.block.startMinutes - normalized.timeMinutes
          : null,
        availableUntil: next ? formatMinutes(next.block.startMinutes) : null,
        nextClass: next ? classResult(next) : null,
        schedule: blocks.map((entry) => ({
          ...classResult(entry),
          state: classState(entry.block, normalized.timeMinutes),
        })),
      });
    }

    results.sort(compareAvailability);
    return results;
  }

  function getRoomSchedule(query) {
    if (!query || typeof query.roomId !== 'string' || !query.roomId.trim()) {
      throw new AvailabilityError('UNKNOWN_ROOM', 'roomId is required');
    }
    const roomId = query.roomId.trim();
    const room = roomById.get(roomId);
    if (!room) {
      throw new AvailabilityError('UNKNOWN_ROOM', `unknown room ID: ${roomId}`, { roomId });
    }
    const { day, date } = resolveDate(query, getToday());
    const timeMinutes = parse24HourTime(query.time);
    const classes = getBlocks(blocksByRoomAndDay, roomId, day, date).map((entry) => ({
      ...classResult(entry),
      state: classState(entry.block, timeMinutes),
    }));
    return {
      roomId,
      room: room.room,
      building: room.building,
      floor: room.floor,
      date,
      day: DAY_NAMES[day],
      time: query.time,
      isOccupied: classes.some((item) => item.state === 'current'),
      classes,
    };
  }

  function getFilterOptions() {
    return structuredClone(filterOptions.publicValue);
  }

  function hasRoom(roomId) {
    return typeof roomId === 'string' && roomById.has(roomId.trim());
  }

  // The term that is current today, else the next one, else the latest one that ended.
  function getMetadata() {
    const current = pickTerm(data.terms, getToday());
    return {
      institution: data.summary.institution || 'Hunter College',
      term: current.term,
      scrapedAt: scrapedAtFor(data.summary, current.term),
      totalSections: data.sections.length,
      totalRooms: data.rooms.length,
      coverageStartDate: current.startDate,
      coverageEndDate: current.endDate,
      scheduleType: 'typical-week',
      coverageNote: `Availability is based on the ${current.term} course schedule.`,
      terms: data.terms.map((item) => ({ ...item })),
    };
  }

  return Object.freeze({
    findAvailableRooms,
    getRoomSchedule,
    getFilterOptions,
    getMetadata,
    hasRoom,
  });
}

function buildBlockIndex(sections) {
  const index = new Map();
  for (const section of sections) {
    if (!index.has(section.roomId)) index.set(section.roomId, new Map());
    const byDay = index.get(section.roomId);
    for (const block of section.meetingBlocks) {
      for (const day of block.days) {
        if (!byDay.has(day)) byDay.set(day, []);
        byDay.get(day).push({ section, block });
      }
    }
  }
  for (const byDay of index.values()) {
    for (const entries of byDay.values()) {
      entries.sort(
        (left, right) =>
          left.block.startMinutes - right.block.startMinutes
          || left.block.endMinutes - right.block.endMinutes
          || left.section.classNumber.localeCompare(right.section.classNumber, undefined, {
            numeric: true,
          }),
      );
    }
  }
  return index;
}

// A section only blocks its room from its first meeting date through its last, inclusive.
function getBlocks(index, roomId, day, date) {
  return (index.get(roomId)?.get(day) || []).filter(
    ({ section }) => section.meetingStartDate <= date && date <= section.meetingEndDate,
  );
}

export function pickTerm(terms, today) {
  const current = terms.filter((item) => item.startDate <= today && today <= item.endDate);
  if (current.length) return current.at(-1);
  const upcoming = terms.filter((item) => item.startDate > today);
  if (upcoming.length) return upcoming[0];
  return [...terms].sort((left, right) => left.endDate.localeCompare(right.endDate)).at(-1);
}

function scrapedAtFor(summary, term) {
  const entry = summary.terms.find((item) => item.term === term);
  return entry?.scrapedAt || summary.scrapedAt || null;
}

// Works out the calendar date and weekday of a query. With a date, the weekday comes from it.
// With only a weekday, the date is the next such weekday on or after today.
function resolveDate(query, today) {
  const hasDate = query.date !== undefined && query.date !== null && query.date !== '';
  const hasDay = query.day !== undefined && query.day !== null && query.day !== '';
  if (!hasDate) {
    const day = normalizeDay(query.day);
    return { day, date: nextDateForDay(day, today) };
  }
  const date = assertIsoDate(query.date);
  const day = dayCodeForDate(date);
  if (hasDay && normalizeDay(query.day) !== day) {
    throw new AvailabilityError(
      'DATE_DAY_MISMATCH',
      `${date} is a ${DAY_NAMES[day]}, not ${query.day}`,
      { date, day: query.day },
    );
  }
  return { day, date };
}

function buildFilterOptions(rooms) {
  const buildings = [...new Set(rooms.map((room) => room.building))].sort();
  const floors = sortFloors([...new Set(rooms.map((room) => room.floor))]);
  const floorsByBuilding = Object.fromEntries(
    buildings.map((building) => [
      building,
      sortFloors([
        ...new Set(
          rooms.filter((room) => room.building === building).map((room) => room.floor),
        ),
      ]),
    ]),
  );
  return {
    buildings: new Set(buildings),
    floors: new Set(floors),
    floorsByBuilding,
    publicValue: { buildings, floors, floorsByBuilding },
  };
}

function validateQuery(query, options, today) {
  if (!query || typeof query !== 'object') {
    throw new AvailabilityError('INVALID_QUERY', 'availability query is required');
  }
  const { day, date } = resolveDate(query, today);
  const timeMinutes = parse24HourTime(query.time);
  const building = optionalString(query.building);
  const floor = query.floor === undefined || query.floor === null || query.floor === ''
    ? null
    : normalizeFloor(query.floor);

  if (building && !options.buildings.has(building)) {
    throw new AvailabilityError('UNKNOWN_BUILDING', `unknown building: ${building}`, { building });
  }
  if (floor) {
    const validFloors = building
      ? new Set(options.floorsByBuilding[building])
      : options.floors;
    if (!validFloors.has(floor)) {
      throw new AvailabilityError(
        'UNKNOWN_FLOOR',
        building ? `building ${building} does not contain floor ${floor}` : `unknown floor: ${floor}`,
        { building, floor },
      );
    }
  }
  return { day, date, timeMinutes, building, floor };
}

function optionalString(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || !value.trim()) {
    throw new AvailabilityError('UNKNOWN_BUILDING', 'building must be a non-empty string');
  }
  return value.trim();
}

function classResult({ section, block }) {
  return {
    classNumber: section.classNumber,
    subjectCode: section.subjectCode,
    subjectName: section.subjectName || section.subjectCode,
    courseTopic: section.courseTopic || section.subjectName || section.subjectCode,
    section: section.section,
    instructors: Array.isArray(section.instructor) ? section.instructor : [],
    startTime: block.startTime,
    endTime: block.endTime,
  };
}

function classState(block, timeMinutes) {
  if (timeMinutes < block.startMinutes) return 'upcoming';
  if (timeMinutes < block.endMinutes) return 'current';
  return 'past';
}

function compareAvailability(left, right) {
  const leftDuration = left.availableForMinutes ?? Number.POSITIVE_INFINITY;
  const rightDuration = right.availableForMinutes ?? Number.POSITIVE_INFINITY;
  return rightDuration - leftDuration
    || left.building.localeCompare(right.building)
    || left.room.localeCompare(right.room, undefined, { numeric: true });
}

function sortFloors(floors) {
  return floors.sort((left, right) => {
    const leftNumber = Number(left);
    const rightNumber = Number(right);
    const leftNumeric = Number.isFinite(leftNumber);
    const rightNumeric = Number.isFinite(rightNumber);
    if (leftNumeric && rightNumeric) return leftNumber - rightNumber;
    if (leftNumeric) return -1;
    if (rightNumeric) return 1;
    return left.localeCompare(right);
  });
}
