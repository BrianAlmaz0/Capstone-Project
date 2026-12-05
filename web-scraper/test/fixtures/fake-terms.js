// Fake multi-term data for tests. None of this is real CUNY data.
//
// Rooms:
//   West Bldg W101   classes in Fall and Spring
//   West Bldg W102   classes in Winter only
//   North Bldg 201   classes in Fall only
//   East Bldg E301   classes in Summer only, in two sessions with a gap between them
//   Baker BTB101     never has classes
//
// Dates (all weekdays Monday-Friday, 10:00-11:00 unless noted):
//   2026 Fall Term    08/28/2026 - 12/21/2026   (12/21 is a Monday)
//   2027 Winter Term  01/04/2027 - 01/25/2027
//   2027 Spring Term  01/27/2027 - 05/24/2027
//   2027 Summer Term  session A 05/26/2027 - 06/10/2027, session B 06/14/2027 - 07/01/2027

export const FALL = '2026 Fall Term';
export const WINTER = '2027 Winter Term';
export const SPRING = '2027 Spring Term';
export const SUMMER = '2027 Summer Term';

const WEEK = 'MoTuWeThFr';

export function fakeRoom(name, building, floor, extra = {}) {
  return {
    room: name,
    building,
    floor,
    normalizedRoomName: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    firstSeenTerm: FALL,
    lastSeenTerm: FALL,
    ...extra,
  };
}

export function fakeSection(term, classNumber, room, meetingDates, daysAndTimes, topic = 'Test') {
  return {
    term,
    subjectCode: 'TEST',
    subjectName: 'Test Subject',
    classNumber,
    section: '01-LEC Regular',
    courseTopic: topic,
    instructionMode: 'In Person',
    instructor: ['Test Instructor'],
    meetingDates,
    daysAndTimes,
    room,
  };
}

export function fakeRooms() {
  return [
    fakeRoom('Baker BTB101', 'Baker Building', 1),
    fakeRoom('East Bldg E301', 'East Building', 3),
    fakeRoom('North Bldg 201', 'North Building', 2),
    fakeRoom('West Bldg W101', 'West Building', 1),
    fakeRoom('West Bldg W102', 'West Building', 1),
  ];
}

export function fakeSections() {
  const time = `${WEEK} 10:00AM - 11:00AM`;
  return [
    fakeSection(FALL, '1001', 'West Bldg W101', '08/28/2026 - 12/21/2026', [time]),
    fakeSection(FALL, '1002', 'North Bldg 201', '08/28/2026 - 12/21/2026', [time]),
    fakeSection(WINTER, '2001', 'West Bldg W102', '01/04/2027 - 01/25/2027', [time]),
    fakeSection(SPRING, '3001', 'West Bldg W101', '01/27/2027 - 05/24/2027', [time]),
    fakeSection(
      SUMMER, '4001', 'East Bldg E301', '05/26/2027 - 06/10/2027', [`${WEEK} 1:00PM - 2:00PM`],
    ),
    fakeSection(
      SUMMER, '4002', 'East Bldg E301', '06/14/2027 - 07/01/2027', [`${WEEK} 1:00PM - 2:00PM`],
    ),
  ];
}

export function fakeSummaryEntry(term, sections, startDate, endDate) {
  return {
    term,
    scrapedAt: '2026-11-01T06:00:00.000Z',
    complete: true,
    failedSubjects: [],
    totalSubjectsAttempted: 10,
    totalSubjectsSuccessful: 10,
    totalSectionsParsed: sections.filter((item) => item.term === term).length,
    startDate,
    endDate,
  };
}

export function fakeSummary(sections = fakeSections(), rooms = fakeRooms()) {
  return {
    institution: 'Hunter College',
    institutionCode: 'HTR01',
    totalRooms: rooms.length,
    terms: [
      fakeSummaryEntry(FALL, sections, '2026-08-28', '2026-12-21'),
      fakeSummaryEntry(WINTER, sections, '2027-01-04', '2027-01-25'),
      fakeSummaryEntry(SPRING, sections, '2027-01-27', '2027-05-24'),
      fakeSummaryEntry(SUMMER, sections, '2027-05-26', '2027-07-01'),
    ],
  };
}

export function fakeData() {
  const sections = fakeSections();
  const rooms = fakeRooms();
  return { sections, rooms, summary: fakeSummary(sections, rooms) };
}
