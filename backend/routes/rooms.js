import { Router } from 'express';

// Rooms come from the scraper and are loaded by scripts/seed-rooms.js, so these routes are read-only.
// A room looks like:
// { _id: 'west-bldg-w503', room: 'West Bldg W503', building: 'West Building',
//   roomNumber: 'W503', floor: '5', sourceTerm: '2026 Fall Term', updatedAt: Date }
export default function roomsRouter(db) {
  const router = Router();
  const rooms = db.collection('rooms');

  // GET all rooms, optionally filtered: /api/rooms?building=West Building&floor=5
  router.get('/', async (req, res) => {
    const { building, floor } = req.query;
    const filter = {};
    if (typeof building === 'string' && building) filter.building = building;
    if (typeof floor === 'string' && floor) filter.floor = floor.toUpperCase();
    // numericOrdering sorts "W200" before "W1000"
    const sorted = rooms
      .find(filter)
      .sort({ building: 1, room: 1 })
      .collation({ locale: 'en', numericOrdering: true });
    res.json(await sorted.toArray());
  });

  // GET specific room by its slug, e.g. /api/rooms/west-bldg-w503
  router.get('/:id', async (req, res) => {
    const room = await rooms.findOne({ _id: req.params.id });
    if (!room) return res.status(404).json({ error: 'Room not found' });
    res.json(room);
  });

  return router;
}
