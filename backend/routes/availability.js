import { readFileSync } from 'node:fs';
import { Router } from 'express';
import {
  AvailabilityError,
  createAvailabilityEngine,
} from '../../web-scraper/lib/availability-engine.js';
import { CLOSE_MINUTES, OPEN_MINUTES, minutesFromTime } from '../services/new-york-time.js';

const DATA_DIRECTORY = new URL('../../web-scraper/data/', import.meta.url);
const DAYS = [
  { value: 'monday', label: 'Monday' },
  { value: 'tuesday', label: 'Tuesday' },
  { value: 'wednesday', label: 'Wednesday' },
  { value: 'thursday', label: 'Thursday' },
  { value: 'friday', label: 'Friday' },
  { value: 'saturday', label: 'Saturday' },
  { value: 'sunday', label: 'Sunday' },
];

function readDataFile(name) {
  return JSON.parse(readFileSync(new URL(name, DATA_DIRECTORY), 'utf8'));
}

export const engine = createAvailabilityEngine({
  sections: readDataFile('hunter-all-subjects-schedule.json'),
  rooms: readDataFile('hunter-room-inventory.json'),
  summary: readDataFile('scrape-summary.json'),
});
const roomInventory = readDataFile('hunter-room-inventory.json');
const filterOptions = engine.getFilterOptions();

export function validateSearchHours(time) {
  if (!/^\d{2}:\d{2}$/.test(String(time))) return;
  const [hours, minutes] = String(time).split(':').map(Number);
  if (hours > 23 || minutes > 59) return;
  const totalMinutes = minutesFromTime(String(time));
  if (totalMinutes < OPEN_MINUTES || totalMinutes >= CLOSE_MINUTES) {
    throw new AvailabilityError('OUTSIDE_SEARCH_HOURS', 'time must be from 07:00 through 22:59');
  }
}

function listRooms({ building, floor }) {
  if (typeof building !== 'string' || !filterOptions.buildings.includes(building)) {
    throw new AvailabilityError('UNKNOWN_BUILDING', `unknown building: ${building}`);
  }
  if (floor && !filterOptions.floorsByBuilding[building].includes(String(floor).toUpperCase())) {
    throw new AvailabilityError(
      'UNKNOWN_FLOOR',
      `building ${building} does not contain floor ${floor}`,
    );
  }

  return roomInventory
    .filter((room) => room.building === building)
    .filter((room) => !floor || String(room.floor).toUpperCase() === String(floor).toUpperCase())
    .map((room) => ({
      roomId: room.normalizedRoomName,
      room: room.room,
      building: room.building,
      floor: String(room.floor).toUpperCase(),
      availabilityKnown: false,
    }));
}

export default function availabilityRouter() {
  const router = Router();

  router.get('/filters', (_req, res) => {
    res.json({
      ...engine.getFilterOptions(),
      days: DAYS,
      metadata: engine.getMetadata(),
    });
  });

  router.get('/', (req, res) => {
    try {
      if (!DAYS.some((day) => day.value === String(req.query.day).toLowerCase())) {
        throw new AvailabilityError('INVALID_DAY', 'day must be Monday-Sunday');
      }
      if (req.query.time) validateSearchHours(req.query.time);
      const results = req.query.time
        ? engine.findAvailableRooms({
            day: req.query.day,
            time: req.query.time,
            building: req.query.building,
            floor: req.query.floor,
          })
        : listRooms({ building: req.query.building, floor: req.query.floor });
      res.json({ results, metadata: engine.getMetadata() });
    } catch (error) {
      if (error instanceof AvailabilityError) {
        return res.status(400).json({
          error: error.message,
          code: error.code,
          details: error.details,
        });
      }
      throw error;
    }
  });

  return router;
}
