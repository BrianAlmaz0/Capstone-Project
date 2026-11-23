const DAY_CODES = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

const DAY_ALIASES = new Map([
  ['monday', 'Mo'], ['mon', 'Mo'], ['mo', 'Mo'],
  ['tuesday', 'Tu'], ['tue', 'Tu'], ['tues', 'Tu'], ['tu', 'Tu'],
  ['wednesday', 'We'], ['wed', 'We'], ['we', 'We'],
  ['thursday', 'Th'], ['thu', 'Th'], ['thur', 'Th'], ['thurs', 'Th'], ['th', 'Th'],
  ['friday', 'Fr'], ['fri', 'Fr'], ['fr', 'Fr'],
  ['saturday', 'Sa'], ['sat', 'Sa'], ['sa', 'Sa'],
  ['sunday', 'Su'], ['sun', 'Su'], ['su', 'Su'],
]);

export const DAY_NAMES = Object.freeze({
  Mo: 'Monday',
  Tu: 'Tuesday',
  We: 'Wednesday',
  Th: 'Thursday',
  Fr: 'Friday',
  Sa: 'Saturday',
  Su: 'Sunday',
});

export class AvailabilityError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'AvailabilityError';
    this.code = code;
    this.details = details;
  }
}

export function normalizeDay(value) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new AvailabilityError('INVALID_DAY', 'day is required');
  }
  const day = DAY_ALIASES.get(value.trim().toLowerCase());
  if (!day) {
    throw new AvailabilityError(
      'INVALID_DAY',
      'day must be Monday-Sunday or a standard abbreviation',
      { value },
    );
  }
  return day;
}

export function parse24HourTime(value) {
  if (typeof value !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    throw new AvailabilityError(
      'INVALID_TIME',
      'time must use strict 24-hour HH:MM format',
      { value },
    );
  }
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
}

export function parseDisplayTime(value) {
  if (typeof value !== 'string') {
    throw new AvailabilityError('INVALID_MEETING_TIME', 'meeting time must be a string', { value });
  }
  const match = value.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) {
    throw new AvailabilityError(
      'INVALID_MEETING_TIME',
      'meeting time must use h:mmAM or h:mmPM format',
      { value },
    );
  }
  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  const meridiem = match[3].toUpperCase();
  if (hours < 1 || hours > 12 || minutes > 59) {
    throw new AvailabilityError('INVALID_MEETING_TIME', 'meeting time is out of range', { value });
  }
  if (hours === 12) hours = 0;
  if (meridiem === 'PM') hours += 12;
  return hours * 60 + minutes;
}

export function formatMinutes(minutes) {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

export function parseDaysAndTime(value) {
  if (typeof value !== 'string') {
    throw new AvailabilityError('INVALID_MEETING_TIME', 'daysAndTimes entry must be a string');
  }
  const match = value.trim().match(/^((?:(?:Mo|Tu|We|Th|Fr|Sa|Su))+)[ ]+(.+?)[ ]*-[ ]*(.+)$/);
  if (!match) {
    throw new AvailabilityError(
      'INVALID_MEETING_TIME',
      'meeting block must contain CUNY day codes and a start/end time',
      { value },
    );
  }

  const dayText = match[1];
  const days = dayText.match(/Mo|Tu|We|Th|Fr|Sa|Su/g) || [];
  if (!days.length || days.join('') !== dayText || days.some((day) => !DAY_CODES.includes(day))) {
    throw new AvailabilityError('INVALID_MEETING_DAY', 'meeting block contains an invalid day', { value });
  }

  const startMinutes = parseDisplayTime(match[2]);
  const endMinutes = parseDisplayTime(match[3]);
  if (endMinutes <= startMinutes) {
    throw new AvailabilityError(
      'INVALID_MEETING_TIME',
      'meeting end time must be after its start time',
      { value },
    );
  }

  return {
    raw: value,
    days,
    startMinutes,
    endMinutes,
    startTime: formatMinutes(startMinutes),
    endTime: formatMinutes(endMinutes),
  };
}

export function parseMeetingDates(value) {
  if (typeof value !== 'string') {
    throw new AvailabilityError('INVALID_MEETING_DATES', 'meetingDates must be a string');
  }
  const match = value.match(
    /^(\d{2})\/(\d{2})\/(\d{4})\s*-\s*(\d{2})\/(\d{2})\/(\d{4})$/,
  );
  if (!match) {
    throw new AvailabilityError(
      'INVALID_MEETING_DATES',
      'meetingDates must use MM/DD/YYYY - MM/DD/YYYY format',
      { value },
    );
  }
  const startDate = `${match[3]}-${match[1]}-${match[2]}`;
  const endDate = `${match[6]}-${match[4]}-${match[5]}`;
  if (!isValidIsoDate(startDate) || !isValidIsoDate(endDate) || endDate < startDate) {
    throw new AvailabilityError('INVALID_MEETING_DATES', 'meeting date range is invalid', { value });
  }
  return { startDate, endDate };
}

const WEEKDAY_CODES = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

export function assertIsoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || !isValidIsoDate(value)) {
    throw new AvailabilityError('INVALID_DATE', 'date must be a real YYYY-MM-DD date', { value });
  }
  return value;
}

// The weekday code ('Mo'...) of a YYYY-MM-DD calendar date.
export function dayCodeForDate(date) {
  assertIsoDate(date);
  return WEEKDAY_CODES[new Date(`${date}T00:00:00Z`).getUTCDay()];
}

export function addDays(date, count) {
  assertIsoDate(date);
  const moved = new Date(new Date(`${date}T00:00:00Z`).getTime() + count * 86_400_000);
  return moved.toISOString().slice(0, 10);
}

// Today's calendar date in New York, as YYYY-MM-DD.
export function newYorkToday(now = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now).map(({ type, value }) => [type, value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

// The first date on or after `from` that falls on the given weekday.
export function nextDateForDay(day, from) {
  const wanted = WEEKDAY_CODES.indexOf(day);
  const current = WEEKDAY_CODES.indexOf(dayCodeForDate(from));
  return addDays(from, (wanted - current + 7) % 7);
}

export function normalizeScheduleData({ sections, rooms, summary }) {
  if (!Array.isArray(sections) || sections.length === 0) {
    throw new AvailabilityError('INVALID_DATA', 'sections must be a non-empty array');
  }
  if (!Array.isArray(rooms) || rooms.length === 0) {
    throw new AvailabilityError('INVALID_DATA', 'rooms must be a non-empty array');
  }
  if (!summary || !Array.isArray(summary.terms) || summary.terms.length === 0) {
    throw new AvailabilityError('INVALID_SUMMARY', 'summary.terms must list at least one term');
  }
  const summaryTerms = new Map();
  for (const entry of summary.terms) {
    if (typeof entry?.term !== 'string' || !entry.term.trim()) {
      throw new AvailabilityError('INVALID_SUMMARY', 'every summary term needs a name');
    }
    if (summaryTerms.has(entry.term)) {
      throw new AvailabilityError('INVALID_SUMMARY', `duplicate summary term: ${entry.term}`);
    }
    if (entry.complete !== true) {
      throw new AvailabilityError(
        'INCOMPLETE_DATASET',
        `scrape summary must identify ${entry.term} as a complete dataset`,
        { term: entry.term },
      );
    }
    summaryTerms.set(entry.term, entry);
  }
  if (summary.totalRooms !== rooms.length) {
    throw new AvailabilityError(
      'DATASET_COUNT_MISMATCH',
      'room count does not match the scrape summary',
      { expectedRooms: summary.totalRooms, actualRooms: rooms.length },
    );
  }
  const sectionCounts = new Map();
  for (const section of sections) {
    const name = section?.term;
    if (!summaryTerms.has(name)) {
      throw new AvailabilityError(
        'INVALID_SECTION',
        `section ${section?.classNumber ?? '?'} has a term that is not in the summary`,
        { term: name ?? null },
      );
    }
    sectionCounts.set(name, (sectionCounts.get(name) || 0) + 1);
  }
  for (const [name, entry] of summaryTerms) {
    if ((sectionCounts.get(name) || 0) !== entry.totalSectionsParsed) {
      throw new AvailabilityError(
        'DATASET_COUNT_MISMATCH',
        `schedule section count does not match the scrape summary for ${name}`,
        {
          term: name,
          expectedSections: entry.totalSectionsParsed,
          actualSections: sectionCounts.get(name) || 0,
        },
      );
    }
  }

  const normalizedRooms = rooms.map(normalizeRoom);
  const roomByName = new Map();
  const roomIds = new Set();
  for (const room of normalizedRooms) {
    if (roomIds.has(room.roomId)) {
      throw new AvailabilityError('DUPLICATE_ROOM_ID', `duplicate room ID: ${room.roomId}`);
    }
    roomIds.add(room.roomId);
    roomByName.set(room.room, room);
  }

  const normalizedSections = sections.map((section, index) => {
    const context = { index, classNumber: section?.classNumber ?? null };
    for (const field of ['term', 'classNumber', 'subjectCode', 'section', 'room', 'meetingDates']) {
      if (typeof section?.[field] !== 'string' || !section[field].trim()) {
        throw new AvailabilityError(
          'INVALID_SECTION',
          `section ${index} is missing ${field}`,
          context,
        );
      }
    }
    if (!Array.isArray(section.daysAndTimes) || section.daysAndTimes.length === 0) {
      throw new AvailabilityError(
        'INVALID_SECTION',
        `section ${index} has no meeting blocks`,
        context,
      );
    }

    const room = roomByName.get(section.room.trim());
    if (!room) {
      throw new AvailabilityError(
        'UNKNOWN_SECTION_ROOM',
        `section ${index} references a room absent from the inventory`,
        { ...context, room: section.room },
      );
    }
    const dates = parseMeetingDates(section.meetingDates);
    const meetingBlocks = [...new Set(section.daysAndTimes)].map(parseDaysAndTime);

    return {
      ...section,
      classNumber: section.classNumber.trim(),
      subjectCode: section.subjectCode.trim(),
      section: section.section.trim(),
      room: section.room.trim(),
      roomId: room.roomId,
      building: room.building,
      floor: room.floor,
      meetingStartDate: dates.startDate,
      meetingEndDate: dates.endDate,
      meetingBlocks,
    };
  });

  // A term runs from its earliest meeting start to its latest meeting end.
  const termByName = new Map();
  for (const item of normalizedSections) {
    const entry = termByName.get(item.term)
      || { term: item.term, startDate: item.meetingStartDate, endDate: item.meetingEndDate,
        totalSections: 0 };
    if (item.meetingStartDate < entry.startDate) entry.startDate = item.meetingStartDate;
    if (item.meetingEndDate > entry.endDate) entry.endDate = item.meetingEndDate;
    entry.totalSections += 1;
    termByName.set(item.term, entry);
  }
  const terms = [...termByName.values()].sort(
    (left, right) =>
      left.startDate.localeCompare(right.startDate) || left.term.localeCompare(right.term),
  );
  return {
    sections: normalizedSections,
    rooms: normalizedRooms,
    summary: { ...summary },
    terms,
  };
}

function normalizeRoom(room, index) {
  for (const field of ['room', 'building', 'normalizedRoomName']) {
    if (typeof room?.[field] !== 'string' || !room[field].trim()) {
      throw new AvailabilityError('INVALID_ROOM', `room ${index} is missing ${field}`, { index });
    }
  }
  if (room.floor === null || room.floor === undefined || String(room.floor).trim() === '') {
    throw new AvailabilityError('INVALID_ROOM', `room ${index} is missing floor`, { index });
  }
  return {
    ...room,
    roomId: room.normalizedRoomName.trim(),
    room: room.room.trim(),
    building: room.building.trim(),
    floor: normalizeFloor(room.floor),
  };
}

export function normalizeFloor(value) {
  return String(value).trim().toUpperCase();
}

function isValidIsoDate(value) {
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
