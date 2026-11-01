// Calls to the backend's /api/rooms routes.
import { apiRequestJson } from './request'

export type RoomRecord = {
  _id: string
  room: string
  building: string
  floor: string
}

export function getRoom(roomId: string) {
  return apiRequestJson<RoomRecord>(`/api/rooms/${encodeURIComponent(roomId)}`)
}
