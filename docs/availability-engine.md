# Availability Engine: Backend Handoff

The availability engine is a pure JavaScript module. It does not start a server,
read environment variables, or connect to a database. The backend supplies the
three scraper datasets and wraps the engine methods in HTTP routes.

## Initialize once

```js
import { readFileSync } from 'node:fs';
import { createAvailabilityEngine } from 'hunter-study-spaces-capstone';

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));

const engine = createAvailabilityEngine({
  sections: readJson('data/hunter-all-subjects-schedule.json'),
  rooms: readJson('data/hunter-room-inventory.json'),
  summary: readJson('data/scrape-summary.json'),
});
```

Initialization validates every section and room, parses CUNY meeting strings,
and builds an in-memory room/day index. Create one engine when the backend
starts and reuse it for every request.

## Public methods

### `findAvailableRooms(query)`

```js
const results = engine.findAvailableRooms({
  day: 'Tuesday',       // Full name or standard abbreviation
  time: '14:30',        // Required 24-hour HH:MM
  building: 'West Building', // Optional
  floor: '4',           // Optional string or number
});
```

Only rooms free at the selected time are returned. Class starts are inclusive
and class ends are exclusive: a 10:00–11:00 class occupies its room at 10:00,
and the room becomes available at 11:00.

```json
[
  {
    "roomId": "west-bldg-w415",
    "room": "West Bldg W415",
    "building": "West Building",
    "floor": "4",
    "availableForMinutes": 180,
    "availableUntil": "17:30",
    "nextClass": {
      "classNumber": "12345",
      "subjectCode": "TEST",
      "courseTopic": "Example Course",
      "section": "01-LEC Regular",
      "startTime": "17:30",
      "endTime": "18:45"
    }
  }
]
```

`availableForMinutes`, `availableUntil`, and `nextClass` are `null` when the
room has no later class that day. Those rooms sort first because they have the
longest availability; remaining ties sort by building and natural room order.

### `getRoomSchedule(query)`

```js
const schedule = engine.getRoomSchedule({
  roomId: 'west-bldg-w415',
  day: 'Tuesday',
  time: '14:30',
});
```

Returns the room identity, whether it is occupied at the selected time, and all
of that weekday's classes labeled `past`, `current`, or `upcoming`.

### `getFilterOptions()`

Returns sorted `buildings`, all `floors`, and `floorsByBuilding`. Use these
values to populate filters instead of hard-coding campus locations.

### `getMetadata()`

Returns the institution, term, scrape timestamp, section and room counts, CUNY
date coverage, and this frontend note:

> Availability is based on the 2026 Fall Term course schedule.

The engine intentionally accepts a weekday rather than a calendar date, so its
results represent a typical week within the identified semester.

## Stable validation errors

All expected validation failures throw `AvailabilityError` with `code`,
`message`, and `details` properties.

| Code | Meaning |
| --- | --- |
| `INVALID_QUERY` | No query object was provided |
| `INVALID_DAY` | The weekday is missing or unsupported |
| `INVALID_TIME` | Time is not strict 24-hour `HH:MM` |
| `UNKNOWN_BUILDING` | Building is absent from the inventory |
| `UNKNOWN_FLOOR` | Floor is absent globally or from the selected building |
| `UNKNOWN_ROOM` | Room ID is absent from the inventory |
| `INVALID_DATA` | Schedule or room input is missing |
| `INVALID_SUMMARY` | Dataset term metadata is missing |
| `INCOMPLETE_DATASET` | Scrape summary does not mark the dataset complete |
| `DATASET_COUNT_MISMATCH` | JSON array counts do not match the scrape summary |
| `INVALID_SECTION` | A section is missing a required value |
| `INVALID_ROOM` | A room is missing a required value |
| `UNKNOWN_SECTION_ROOM` | A schedule record references an unknown room |
| `INVALID_MEETING_DAY` | A CUNY meeting day cannot be parsed |
| `INVALID_MEETING_TIME` | A CUNY meeting time cannot be parsed |
| `INVALID_MEETING_DATES` | A CUNY meeting date range cannot be parsed |
| `DUPLICATE_ROOM_ID` | Two inventory rooms normalize to the same ID |

## Express integration example

```js
import express from 'express';
import { AvailabilityError } from 'hunter-study-spaces-capstone';

const app = express();

app.get('/api/rooms/available', (req, res) => {
  try {
    const rooms = engine.findAvailableRooms(req.query);
    res.json(rooms);
  } catch (error) {
    if (error instanceof AvailabilityError) {
      return res.status(400).json({
        error: error.code,
        message: error.message,
        details: error.details,
      });
    }
    throw error;
  }
});
```

Recommended routes:

- `GET /api/rooms/available?day=Tuesday&time=14:30&building=West%20Building&floor=4`
- `GET /api/rooms/:roomId/schedule?day=Tuesday&time=14:30`
- `GET /api/rooms/filters`
- `GET /api/schedule/metadata`

The route layer should translate HTTP parameters and errors only. Schedule
parsing, filters, room occupancy, sorting, and next-class calculations remain
inside this engine.
