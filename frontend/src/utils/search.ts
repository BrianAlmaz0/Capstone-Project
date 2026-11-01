import type { RoomResult } from '../types/room'

export type SearchFieldErrors = {
  building?: string
  day?: string
  time?: string
  floor?: string
}

export type SearchInput = {
  building: string
  day: string
  time: string
  floor: string
}

export type RoomQueryStatus = 'ready' | 'no-match' | 'source-empty' | 'failed'

const TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/
const SEARCH_OPEN_MINUTES = 7 * 60
const SEARCH_CLOSE_MINUTES = 23 * 60

export type DefaultSearchMoment = {
  day: string
  dayLabel: string
  time: string
  adjustment: 'before-open' | 'after-close' | null
}

export function defaultSearchMoment(now = new Date()): DefaultSearchMoment {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
    weekday: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now).map(({ type, value }) => [type, value]))
  const currentMinutes = Number(parts.hour) * 60 + Number(parts.minute)

  if (currentMinutes >= SEARCH_CLOSE_MINUTES) {
    const nextDate = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day) + 1, 12))
    const dayLabel = nextDate.toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long' })
    return { day: dayLabel.toLowerCase(), dayLabel, time: '07:00', adjustment: 'after-close' }
  }
  if (currentMinutes < SEARCH_OPEN_MINUTES) {
    return { day: parts.weekday.toLowerCase(), dayLabel: parts.weekday, time: '07:00', adjustment: 'before-open' }
  }
  return {
    day: parts.weekday.toLowerCase(), dayLabel: parts.weekday,
    time: `${parts.hour}:${parts.minute}`, adjustment: null,
  }
}

export function normalizeSearchTime(time: string): string {
  const match = /^(\d{2}:\d{2})/.exec(time.trim())
  return match?.[1] ?? time.trim()
}

export function listedFloors(
  rooms: readonly RoomResult[],
  building: string,
): string[] {
  const floors = new Set<string>()

  for (const room of rooms) {
    if (room.building === building && room.floor !== null) {
      floors.add(String(room.floor))
    }
  }

  return [...floors].sort((left, right) => Number(left) - Number(right))
}

export function validateSearch(
  input: SearchInput,
  allowed: {
    buildings: readonly string[]
    days: readonly string[]
    floors: readonly string[]
  },
): SearchFieldErrors {
  const errors: SearchFieldErrors = {}
  const time = normalizeSearchTime(input.time)

  if (!input.building) {
    errors.building = 'Please select a building.'
  } else if (!allowed.buildings.includes(input.building)) {
    errors.building = 'Select a building from the list.'
  }

  if (!input.day) {
    errors.day = 'Please select a day.'
  } else if (!allowed.days.includes(input.day)) {
    errors.day = 'Select a day from the list.'
  }

  if (!time) {
    errors.time = 'Please choose a time.'
  } else if (!TIME_PATTERN.test(time)) {
    errors.time = 'Enter a valid time.'
  } else {
    const [hours, minutes] = time.split(':').map(Number)
    const totalMinutes = hours * 60 + minutes
    if (totalMinutes < SEARCH_OPEN_MINUTES || totalMinutes >= SEARCH_CLOSE_MINUTES) {
      errors.time = 'Choose a time from 7:00 AM through 10:59 PM.'
    }
  }

  if (input.floor && !allowed.floors.includes(input.floor)) {
    errors.floor = 'Select a floor listed for this building.'
  }

  return errors
}

export function classifyRoomQuery(
  rooms: readonly RoomResult[],
  criteria: { building: string; floor: string },
): { status: Exclude<RoomQueryStatus, 'failed'>; rooms: RoomResult[] } {
  const roomsInBuilding = rooms.filter((room) => room.building === criteria.building)

  if (roomsInBuilding.length === 0) {
    return { status: 'source-empty', rooms: [] }
  }

  if (!criteria.floor) {
    return { status: 'ready', rooms: roomsInBuilding }
  }

  const roomsOnFloor = roomsInBuilding.filter(
    (room) => room.floor !== null && String(room.floor) === criteria.floor,
  )

  if (roomsOnFloor.length === 0) {
    return { status: 'no-match', rooms: [] }
  }

  return { status: 'ready', rooms: roomsOnFloor }
}
