import type { RoomAvailability } from '../types/availability'

export const SAMPLE_DAY_OPTIONS = [
  { value: 'monday', label: 'Monday' },
  { value: 'wednesday', label: 'Wednesday' },
] as const

export type SampleDay = (typeof SAMPLE_DAY_OPTIONS)[number]['value']

type SampleAvailabilityRecord = {
  roomId: string
  day: SampleDay
  time: string
  availability: RoomAvailability
}

/**
 * Fixed demonstration schedules for the availability screens.
 * These records are not official Hunter College schedules.
 * Matching is exact on room, day, and time. This module does not calculate
 * free time, and callers must not use it to fill in a failed live request.
 */
const SAMPLE_AVAILABILITY: readonly SampleAvailabilityRecord[] = [
  {
    roomId: 'n-201',
    day: 'monday',
    time: '14:00',
    availability: {
      status: 'available',
      availableDurationMinutes: 90,
      nextClassStart: '16:00',
    },
  },
  {
    roomId: 'n-205',
    day: 'monday',
    time: '14:00',
    availability: {
      status: 'unavailable',
      nextClassStart: '15:30',
    },
  },
  {
    roomId: 'n-201',
    day: 'monday',
    time: '16:00',
    availability: {
      status: 'unavailable',
    },
  },
  {
    roomId: 'n-205',
    day: 'monday',
    time: '09:00',
    availability: {
      status: 'available',
      nextClassStart: null,
    },
  },
  {
    roomId: 'w-304',
    day: 'monday',
    time: '14:00',
    availability: {
      status: 'available',
      availableDurationMinutes: 45,
      nextClassStart: '14:45',
    },
  },
  {
    roomId: 'w-310',
    day: 'monday',
    time: '14:00',
    availability: {
      status: 'available',
      availableDurationMinutes: 180,
      nextClassStart: '17:00',
    },
  },
  {
    roomId: 'w-304',
    day: 'wednesday',
    time: '09:00',
    availability: {
      status: 'available',
      availableDurationMinutes: 120,
      nextClassStart: '11:00',
    },
  },
  {
    roomId: 'w-310',
    day: 'wednesday',
    time: '09:00',
    availability: {
      status: 'unavailable',
      nextClassStart: '10:30',
    },
  },
  {
    roomId: 'w-310',
    day: 'wednesday',
    time: '16:00',
    availability: {
      status: 'available',
      nextClassStart: null,
    },
  },
]

export function getSampleDayLabel(day: string): string {
  return SAMPLE_DAY_OPTIONS.find((option) => option.value === day)?.label ?? day
}

export function findSampleAvailability(
  roomId: string,
  day: string,
  time: string,
): RoomAvailability | null {
  const normalizedTime = /^(\d{2}:\d{2})/.exec(time)?.[1] ?? time
  const match = SAMPLE_AVAILABILITY.find(
    (record) =>
      record.roomId === roomId && record.day === day && record.time === normalizedTime,
  )

  return match?.availability ?? null
}
