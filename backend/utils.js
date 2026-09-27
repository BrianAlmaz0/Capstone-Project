import { ObjectId } from 'mongodb';

// Returns an ObjectId, or null if the id isn't a valid one
export function toObjectId(id) {
  return ObjectId.isValid(id) ? new ObjectId(id) : null;
}
