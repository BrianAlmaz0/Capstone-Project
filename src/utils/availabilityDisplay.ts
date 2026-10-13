import { getSampleDayLabel } from '../data/sampleAvailability'
import type { AvailabilityDisplay, RoomAvailability } from '../types/availability'
import type { SearchCriteria } from '../state/studentWorkflow'
import { formatClockTime } from './time'

export function toAvailabilityDisplay(
  criteria: SearchCriteria | null,
  availability: RoomAvailability | null,
): AvailabilityDisplay {
  if (!criteria) {
    return { kind: 'no-selection' }
  }

  const dayLabel = getSampleDayLabel(criteria.day)
  const timeLabel = formatClockTime(criteria.time)

  if (!availability) {
    return { kind: 'missing', dayLabel, timeLabel }
  }

  return { kind: 'ready', dayLabel, timeLabel, availability }
}
