/*Loads the scraper's room inventory into the `rooms` collection.
  Usage: npm run seed:rooms

  What it does:
   1. Reads web-scraper/data/hunter-room-inventory.json and converts each record to a room document.
   2. Stops if the database still has rooms in the old {name, building, floor} format.
   3. Adds or updates every room from the file. Rooms are permanent: a room that is not in the
      file is left alone, never deleted.
   4. Creates the indexes on the `rooms` collection.
*/

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { MongoClient } from 'mongodb';

// Settings

// The scraper's output, committed in web-scraper/data/
const INVENTORY_FILE = new URL('../../web-scraper/data/hunter-room-inventory.json', import.meta.url);

// The only building names a room is allowed to have
export const BUILDINGS = new Set([
  'Baker Building',
  'East Building',
  'North Building',
  'Roosevelt House',
  'Silberman',
  'Thomas Hunter Hall',
  'West Building',
]);

// Pass --delete-old-format to remove old-format rooms instead of stopping (step 2)
const DELETE_OLD_FORMAT = process.argv.includes('--delete-old-format');

// Old-format rooms are the ones without a `room` field
export const OLD_FORMAT_FILTER = { room: { $exists: false } };

async function main() {
  const rooms = loadRoomsFromFile();

  const client = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
  await client.connect();

  try {
    const collection = client.db().collection('rooms');

    const canContinue = await handleOldFormatRooms(collection);
    if (!canContinue) return;

    const counts = await saveRooms(collection, rooms);

    await createIndexes(collection);

    console.log(
      `Rooms: ${rooms.length} in file, ${counts.added} added, ` +
        `${counts.updated} updated`,
    );
  } finally {
    await client.close();
  }
}

// Step 1: read and convert the scraper's data

function loadRoomsFromFile() {
  const records = JSON.parse(readFileSync(INVENTORY_FILE, 'utf8'));
  return buildRooms(records, new Date());
}

// Converts the scraper's records to room documents and checks that ids are unique.
export function buildRooms(records, updatedAt) {
  const rooms = records.map((record) => toRoom(record, updatedAt));

  const ids = new Set(rooms.map((room) => room._id));
  if (ids.size !== rooms.length) {
    throw new Error('Two rooms share the same normalizedRoomName');
  }

  return rooms;
}

// Converts one scraper record into a room document.
// Throws on anything unexpected rather than storing bad data.
export function toRoom(record, updatedAt) {
  const { room, building, floor, normalizedRoomName, firstSeenTerm, lastSeenTerm } = record;

  if (typeof room !== 'string' || !room) {
    throw new Error(`Bad room: ${JSON.stringify(record)}`);
  }
  if (!BUILDINGS.has(building)) {
    throw new Error(`Unknown building for ${room}: ${building}`);
  }
  if (typeof normalizedRoomName !== 'string' || !normalizedRoomName) {
    throw new Error(`Missing normalizedRoomName for ${room}`);
  }

  const isFloorInteger = Number.isInteger(floor);
  const isFloorString = typeof floor === 'string' && floor.trim() !== '';
  if (!isFloorInteger && !isFloorString) {
    throw new Error(`Bad floor for ${room}: ${JSON.stringify(floor)}`);
  }
  for (const [field, value] of Object.entries({ firstSeenTerm, lastSeenTerm })) {
    if (typeof value !== 'string' || !value) throw new Error(`Missing ${field} for ${room}`);
  }

  return {
    _id: normalizedRoomName,
    room,
    building,
    roomNumber: room.split(/\s+/).at(-1),
    floor: String(floor).toUpperCase(), //For C floor.
    firstSeenTerm,
    lastSeenTerm,
    updatedAt,
  };
}

// Step 2: deal with rooms left over from before the scraper's format

// Returns true if the seed can continue, false if it should stop.
export async function handleOldFormatRooms(collection, deleteOldFormat = DELETE_OLD_FORMAT) {
  const oldRooms = await collection.find(OLD_FORMAT_FILTER).toArray();
  if (oldRooms.length === 0) return true;

  if (!deleteOldFormat) {
    console.error(`Found ${oldRooms.length} room(s) in the old {name, building, floor} format:`);
    for (const room of oldRooms) console.error(' ', JSON.stringify(room));
    console.error('Re-run with --delete-old-format to remove them. Nothing was changed.');
    process.exitCode = 1;
    return false;
  }

  await collection.deleteMany(OLD_FORMAT_FILTER);
  console.log(`Deleted ${oldRooms.length} old-format room(s)`);
  return true;
}

// Step 3: write the rooms

// Adds or updates every room in the list. Nothing is ever deleted: rooms are permanent, and a
// room with no classes this term is simply free.
export async function saveRooms(collection, rooms) {
  const writes = rooms.map((room) => ({
    replaceOne: { filter: { _id: room._id }, replacement: room, upsert: true },
  }));
  const result = await collection.bulkWrite(writes);
  return { added: result.upsertedCount, updated: result.modifiedCount };
}

export async function createIndexes(collection) {
  // No two rooms can have the same CUNY room string
  await collection.createIndex({ room: 1 }, { unique: true });
  // Speeds up filtering
  await collection.createIndex({ building: 1, floor: 1 });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
