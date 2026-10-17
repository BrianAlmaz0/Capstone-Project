import type { RoomAvailability } from '../types/availability'
import type { RoomResult, RoomScheduleEntry } from '../types/room'

export type DayOption = {
  value: string
  label: string
}

export type ScheduleMetadata = {
  term: string
  totalSections: number
  totalRooms: number
  coverageStartDate: string
  coverageEndDate: string
  coverageNote: string
}

export type AvailabilityFilters = {
  buildings: string[]
  floors: string[]
  floorsByBuilding: Record<string, string[]>
  days: DayOption[]
  metadata: ScheduleMetadata
}

type ApiAvailabilityResult = {
  roomId: string
  room: string
  building: string
  floor: string
  availableForMinutes?: number | null
  availableUntil?: string | null
  availabilityKnown?: boolean
  schedule?: RoomScheduleEntry[]
}

export type AvailabilitySearchResult = {
  rooms: RoomResult[]
  availabilityByRoomId: Record<string, RoomAvailability>
  metadata: ScheduleMetadata
}

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url)
  const body = await response.json().catch(() => null)

  if (!response.ok) {
    throw new Error(body?.error ?? 'The schedule service did not respond.')
  }
  return body as T
}

export function fetchAvailabilityFilters(): Promise<AvailabilityFilters> {
  return getJson('/api/availability/filters')
}

export async function fetchAvailableRooms(query: {
  building: string
  floor: string
  day: string
  time: string
}): Promise<AvailabilitySearchResult> {
  const params = new URLSearchParams({
    building: query.building,
    day: query.day,
  })
  if (query.floor) params.set('floor', query.floor)
  if (query.time) params.set('time', query.time)

  const response = await getJson<{
    results: ApiAvailabilityResult[]
    metadata: ScheduleMetadata
  }>(`/api/availability?${params}`)

  const rooms = response.results.map((result) => ({
    id: result.roomId,
    roomName: result.room,
    building: result.building,
    floor: result.floor,
    schedule: result.schedule ?? [],
  }))
  const availabilityByRoomId = Object.fromEntries(
    response.results.filter((result) => result.availabilityKnown !== false).map((result) => [
      result.roomId,
      {
        status: 'available' as const,
        ...(result.availableForMinutes === null || result.availableForMinutes === undefined
          ? {}
          : { availableDurationMinutes: result.availableForMinutes }),
        nextClassStart: result.availableUntil ?? null,
      },
    ]),
  )

  return { rooms, availabilityByRoomId, metadata: response.metadata }
}
