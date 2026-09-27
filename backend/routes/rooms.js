import { Router } from 'express';
import { toObjectId } from '../utils.js';

export default function roomsRouter(db) {
  const router = Router();
  const rooms = db.collection('rooms');

  // GET all rooms
  router.get('/', async (req, res) => {
    res.json(await rooms.find().toArray());
  });

  // GET specific room
  router.get('/:id', async (req, res) => {
    const _id = toObjectId(req.params.id);
    const room = _id && (await rooms.findOne({ _id }));
    if (!room) return res.status(404).json({ error: 'Room not found' });
    res.json(room);
  });

  // POST create a room
  router.post('/', async (req, res) => {
    const { name, building, floor } = req.body ?? {};
    if (!name || !building) {
      return res.status(400).json({ error: 'name and building are required' });
    }
    const room = { name, building, floor: floor ?? null };
    const result = await rooms.insertOne(room);
    res.status(201).json({ _id: result.insertedId, ...room });
  });

  // PUT update a room
  router.put('/:id', async (req, res) => {
    const _id = toObjectId(req.params.id);
    const { name, building, floor } = req.body ?? {};
    const updates = {};
    if (name !== undefined) updates.name = name;
    if (building !== undefined) updates.building = building;
    if (floor !== undefined) updates.floor = floor;
    const room =
      _id &&
      (await rooms.findOneAndUpdate({ _id }, { $set: updates }, { returnDocument: 'after' }));
    if (!room) return res.status(404).json({ error: 'Room not found' });
    res.json(room);
  });

  // DELETE a room
  router.delete('/:id', async (req, res) => {
    const _id = toObjectId(req.params.id);
    const room = _id && (await rooms.findOneAndDelete({ _id }));
    if (!room) return res.status(404).json({ error: 'Room not found' });
    res.json(room);
  });

  return router;
}
