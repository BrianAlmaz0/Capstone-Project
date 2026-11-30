import { CLOSE_MINUTES, minutesFromTime, newYorkParts, OPEN_MINUTES } from './newYorkTime'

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

export type RoomQueryStatus = 'ready' | 'no-match' | 'failed'

const TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/

export type DefaultSearchMoment = {
  day: string
  dayLabel: string
  time: string
  adjustment: 'before-open' | 'after-close' | null
}

export function defaultSearchMoment(now = new Date()): DefaultSearchMoment {
  const parts = newYorkParts(now)
  const currentMinutes = Number(parts.hour) * 60 + Number(parts.minute)
  const weekday = parts.weekday

  if (currentMinutes >= CLOSE_MINUTES) {
    const nextDate = new Date(Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day) + 1,
      12,
    ))
    const dayLabel = nextDate.toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long' })
    return { day: dayLabel.toLowerCase(), dayLabel, time: '07:00', adjustment: 'after-close' }
  }
  if (currentMinutes < OPEN_MINUTES) {
    return {
      day: weekday.toLowerCase(),
      dayLabel: weekday,
      time: '07:00',
      adjustment: 'before-open',
    }
  }
  return {
    day: weekday.toLowerCase(),
    dayLabel: weekday,
    time: `${parts.hour}:${parts.minute}`,
    adjustment: null,
  }
}

// Today's New York date (YYYY-MM-DD)
function newYorkDate(now: Date): string {
  const parts = newYorkParts(now)
  return `${parts.year}-${parts.month}-${parts.day}`
}

function formatIsoDate(date: string): string {
  const [year, month, day] = date.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString('en-US', {
    timeZone: 'UTC',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  })
}

// The schedule is a typical week of one term, and it doesn't know the term's dates. Outside them
// (breaks, or before the next term is scraped) results still follow that term's classes, so the
// search page warns about it. Returns the warning, or null while today is inside the term.
export function outOfTermNotice(
  metadata: { term: string; coverageStartDate: string; coverageEndDate: string },
  now = new Date(),
): string | null {
  const today = newYorkDate(now)
  if (today > metadata.coverageEndDate) {
    return `The ${metadata.term} ended on ${formatIsoDate(metadata.coverageEndDate)}. Results and check-ins still follow that term's class schedule, so rooms may be free or closed regardless of what is shown.`
  }
  if (today < metadata.coverageStartDate) {
    return `The ${metadata.term} starts on ${formatIsoDate(metadata.coverageStartDate)}. Results and check-ins already follow that term's class schedule.`
  }
  return null
}

export function normalizeSearchTime(time: string): string {
  const match = /^(\d{2}:\d{2})/.exec(time.trim())
  return match?.[1] ?? time.trim()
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
    const totalMinutes = minutesFromTime(time)
    if (totalMinutes < OPEN_MINUTES || totalMinutes >= CLOSE_MINUTES) {
      errors.time = 'Choose a time from 7:00 AM through 10:59 PM.'
    }
  }

  if (input.floor && !allowed.floors.includes(input.floor)) {
    errors.floor = 'Select a floor listed for this building.'
  }

  return errors
}
