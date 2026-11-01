import { ObjectId } from 'mongodb';

// Returns an ObjectId, or null if the id isn't a valid one
export function toObjectId(id) {
  return ObjectId.isValid(id) ? new ObjectId(id) : null;
}

// Emails are stored trimmed and lowercased, so lookups don't depend on how the student typed it
export function normalizeEmail(email) {
  return email.trim().toLowerCase();
}

// Returns the trimmed room ID, or null when it is not a non-empty string
export function cleanRoomId(value) {
  if (typeof value !== 'string') return null;
  return value.trim() || null;
}
