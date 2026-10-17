import type { AvailabilityDisplay, RoomAvailability } from '../types/availability'
import type { SearchCriteria } from '../state/studentWorkflow'
import { formatClockTime } from './time'
import { getDayLabel } from './day'

export function toAvailabilityDisplay(
  criteria: SearchCriteria | null,
  availability: RoomAvailability | null,
): AvailabilityDisplay {
  if (!criteria) {
    return { kind: 'no-selection' }
  }

  if (!criteria.time) {
    return { kind: 'no-time', dayLabel: getDayLabel(criteria.day) }
  }

  const dayLabel = getDayLabel(criteria.day)
  const timeLabel = formatClockTime(criteria.time)

  if (!availability) {
    return { kind: 'missing', dayLabel, timeLabel }
  }

  return { kind: 'ready', dayLabel, timeLabel, availability }
}
