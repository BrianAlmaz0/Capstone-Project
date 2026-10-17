import type { RoomResult } from '../types/room'

// Frontend development examples only; these are not Hunter inventory or live availability.
export const MOCK_ROOM_RESULTS: readonly RoomResult[] = [
  {
    id: 'n-201',
    roomName: 'N-201',
    building: 'North Building',
    floor: 2,
    capacity: 30,
    features: ['Whiteboard', 'Projector'],
  },
  {
    id: 'n-205',
    roomName: 'N-205',
    building: 'North Building',
    floor: null,
  },
  {
    id: 'w-304',
    roomName: 'W-304',
    building: 'West Building',
    floor: 3,
    capacity: 24,
    features: ['Whiteboard'],
  },
  {
    id: 'w-310',
    roomName: 'W-310',
    building: 'West Building',
    floor: 3,
    capacity: 18,
  },
]

export function getRoomById(roomId: string): RoomResult | undefined {
  return MOCK_ROOM_RESULTS.find((room) => room.id === roomId)
}
