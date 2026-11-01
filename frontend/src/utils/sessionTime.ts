import {
  CLOSE_MINUTES,
  minutesFromTime,
  newYorkParts,
  OPEN_MINUTES,
  TIME_ZONE,
} from './newYorkTime'

export const MIN_PLAN_MINUTES = 15
const SLOT_MINUTES = 30
const DAY_MS = 86_400_000

export type PlanDay = { date: string; day: string; label: string }

function padTwo(value: number): string {
  return String(value).padStart(2, '0')
}

// Start times a student can pick, every half hour while the building is open.
export const timeSlots: string[] = Array.from(
  { length: (CLOSE_MINUTES - OPEN_MINUTES) / SLOT_MINUTES },
  (_, index) => {
    const minutes = OPEN_MINUTES + index * SLOT_MINUTES
    return `${padTwo(Math.floor(minutes / 60))}:${padTwo(minutes % 60)}`
  },
)

export function newYorkNow(): { date: string; minutes: number } {
  const parts = newYorkParts()
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
  }
}

export function nextSevenDays(): PlanDay[] {
  const [year, month, day] = newYorkNow().date.split('-').map(Number)
  const start = Date.UTC(year, month - 1, day, 12)

  return Array.from({ length: 7 }, (_, index) => {
    const value = new Date(start + index * DAY_MS)
    const date = [
      value.getUTCFullYear(),
      padTwo(value.getUTCMonth() + 1),
      padTwo(value.getUTCDate()),
    ].join('-')
    return {
      date,
      day: value.toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short' }),
      label: value.toLocaleDateString('en-US', {
        timeZone: 'UTC',
        month: 'short',
        day: 'numeric',
      }),
    }
  })
}

// A start time this close to now is too soon to plan for.
const SLOT_LEAD_MINUTES = 5

export function isSlotTooSoon(slot: string): boolean {
  return minutesFromTime(slot) <= newYorkNow().minutes + SLOT_LEAD_MINUTES
}

export function firstBookableSlotToday(): string | undefined {
  return timeSlots.find((slot) => !isSlotTooSoon(slot))
}

export function displaySlot(value: string): string {
  const [hour, minute] = value.split(':').map(Number)
  return new Date(Date.UTC(2020, 0, 1, hour, minute)).toLocaleTimeString('en-US', {
    timeZone: 'UTC',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function localEnd(value: string): string {
  return new Date(value).toLocaleTimeString('en-US', {
    timeZone: TIME_ZONE,
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function planDayLabel(value: string): string {
  return new Date(value).toLocaleDateString('en-US', {
    timeZone: TIME_ZONE,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  })
}
