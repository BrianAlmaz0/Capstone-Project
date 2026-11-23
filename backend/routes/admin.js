import { Router } from 'express';
import { engine } from './availability.js';
import { cleanRoomId } from '../utils.js';
import { parseHistoryQuery, roomCheckinHistory } from '../services/checkin-history.js';

// Moderators only: server.js puts requireAuth and requireModerator in front of this router.
// There is no route by student on purpose; students are only seen by looking at a room.
export default function adminRouter(db, roomEngine = engine) {
  const router = Router();

  const wrap = fn => async (req, res, next) => {
    try {
      await fn(req, res);
    } catch (e) {
      next(e);
    }
  };

  router.get('/rooms/:roomId/checkins', wrap(async (req, res) => {
    const roomId = cleanRoomId(req.params.roomId) ?? '';
    // A room with no classes this term is still a room.
    if (!roomEngine.hasRoom(roomId)) return res.status(404).json({ error: 'Room not found.' });
    const query = parseHistoryQuery(req.query);
    if (query.error) return res.status(400).json({ error: query.error });
    res.json(await roomCheckinHistory(db, { roomId, ...query }));
  }));

  return router;
}
