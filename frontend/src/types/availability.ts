export type AvailabilityStatus = 'available' | 'unavailable'

/**
 * Availability for one room at one selected day and time.
 * Omit a field when the source did not provide it.
 * `nextClassStart: null` means the source explicitly reported no later class.
 */
export type RoomAvailability = {
  status: AvailabilityStatus
  availableDurationMinutes?: number
  nextClassStart?: string | null
}

export type AvailabilityDisplay =
  | { kind: 'no-selection' }
  | { kind: 'no-time'; dayLabel: string }
  | { kind: 'missing'; dayLabel: string; timeLabel: string }
  | {
      kind: 'ready'
      dayLabel: string
      timeLabel: string
      availability: RoomAvailability
    }
