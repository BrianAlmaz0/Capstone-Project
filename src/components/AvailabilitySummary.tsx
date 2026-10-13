import type { AvailabilityDisplay } from '../types/availability'
import { formatClockTime, formatDurationMinutes } from '../utils/time'

type AvailabilitySummaryProps = {
  display: AvailabilityDisplay
  variant?: 'card' | 'detail'
  sourceNote?: string
}

export function availabilityStatusLabel(display: AvailabilityDisplay): string {
  if (display.kind === 'ready') {
    return display.availability.status === 'available' ? 'Available' : 'Unavailable'
  }

  if (display.kind === 'missing') {
    return 'No schedule'
  }

  return 'No time selected'
}

export function availabilityStatusClass(display: AvailabilityDisplay): string {
  if (display.kind === 'ready' && display.availability.status === 'available') {
    return 'room-card__availability'
  }

  if (display.kind === 'ready') {
    return 'room-card__availability is-unavailable'
  }

  return 'room-card__availability is-unknown'
}

function AvailabilitySummary({
  display,
  variant = 'card',
  sourceNote,
}: AvailabilitySummaryProps) {
  const availability = display.kind === 'ready' ? display.availability : null
  const duration =
    availability?.status === 'available' && availability.availableDurationMinutes !== undefined
      ? formatDurationMinutes(availability.availableDurationMinutes)
      : null
  const nextClass =
    availability?.nextClassStart
      ? formatClockTime(availability.nextClassStart)
      : null

  return (
    <div className="availability-summary">
      {variant === 'detail' && (
        <h2 id="room-availability-title">Availability</h2>
      )}

      {display.kind !== 'no-selection' && variant === 'detail' && (
        <p className="availability-summary__when">
          For {display.dayLabel} at <time>{display.timeLabel}</time>
        </p>
      )}

      {variant === 'detail' && (
        <p className="availability-summary__detail">{availabilityStatusLabel(display)}</p>
      )}

      {duration && <p className="availability-summary__detail">Available for {duration}</p>}

      {nextClass && (
        <p className="availability-summary__detail">
          Next class: <time>{nextClass}</time>
        </p>
      )}

      {availability?.status === 'available' &&
        availability.availableDurationMinutes === undefined && (
          <p className="availability-summary__missing">Remaining time is not listed.</p>
        )}

      {availability?.nextClassStart === null && (
        <p className="availability-summary__detail">No later class is listed.</p>
      )}

      {display.kind === 'missing' && (
        <p className="availability-summary__missing">
          Schedule information is unavailable for this day and time.
        </p>
      )}

      {display.kind === 'no-selection' && (
        <p className="availability-summary__missing">
          Schedule information is unavailable until a day and time are selected.
        </p>
      )}

      {variant === 'detail' && sourceNote && (
        <p className="room-results__development-note">{sourceNote}</p>
      )}
    </div>
  )
}

export default AvailabilitySummary
