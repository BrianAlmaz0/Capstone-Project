import type { RoomResult } from '../../types/room'

// Test data only; these are not Hunter inventory or live availability.
export const MOCK_ROOM_RESULTS: readonly RoomResult[] = [
  {
    id: 'n-201',
    roomName: 'N-201',
    building: 'North Building',
    floor: '2',
  },
  {
    id: 'n-205',
    roomName: 'N-205',
    building: 'North Building',
    floor: '3',
  },
  {
    id: 'w-304',
    roomName: 'W-304',
    building: 'West Building',
    floor: '3',
  },
  {
    id: 'w-310',
    roomName: 'W-310',
    building: 'West Building',
    floor: '3',
  },
]
