import {
  AvailabilityError,
  DAY_NAMES,
  formatMinutes,
  normalizeDay,
  normalizeFloor,
  normalizeScheduleData,
  parse24HourTime,
} from './schedule-model.js';

export { AvailabilityError } from './schedule-model.js';

export function createAvailabilityEngine(input) {
  const data = normalizeScheduleData(input);
  const roomById = new Map(data.rooms.map((room) => [room.roomId, room]));
  const blocksByRoomAndDay = buildBlockIndex(data.sections);
  const filterOptions = buildFilterOptions(data.rooms);

  function findAvailableRooms(query) {
    const normalized = validateQuery(query, filterOptions);
    const results = [];

    for (const room of data.rooms) {
      if (normalized.building && room.building !== normalized.building) continue;
      if (normalized.floor && room.floor !== normalized.floor) continue;

      const blocks = getBlocks(blocksByRoomAndDay, room.roomId, normalized.day);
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
    const day = normalizeDay(query.day);
    const timeMinutes = parse24HourTime(query.time);
    const classes = getBlocks(blocksByRoomAndDay, roomId, day).map((entry) => ({
      ...classResult(entry),
      state: classState(entry.block, timeMinutes),
    }));
    return {
      roomId,
      room: room.room,
      building: room.building,
      floor: room.floor,
      day: DAY_NAMES[day],
      time: query.time,
      isOccupied: classes.some((item) => item.state === 'current'),
      classes,
    };
  }

  function getFilterOptions() {
    return structuredClone(filterOptions.publicValue);
  }

  function getMetadata() {
    return {
      institution: data.summary.institution || 'Hunter College',
      term: data.summary.term,
      scrapedAt: data.summary.scrapedAt || null,
      totalSections: data.sections.length,
      totalRooms: data.rooms.length,
      coverageStartDate: data.coverage.startDate,
      coverageEndDate: data.coverage.endDate,
      scheduleType: 'typical-week',
      coverageNote: `Availability is based on the ${data.summary.term} course schedule.`,
    };
  }

  return Object.freeze({
    findAvailableRooms,
    getRoomSchedule,
    getFilterOptions,
    getMetadata,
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

function getBlocks(index, roomId, day) {
  return index.get(roomId)?.get(day) || [];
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

function validateQuery(query, options) {
  if (!query || typeof query !== 'object') {
    throw new AvailabilityError('INVALID_QUERY', 'availability query is required');
  }
  const day = normalizeDay(query.day);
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
  return { day, timeMinutes, building, floor };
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
