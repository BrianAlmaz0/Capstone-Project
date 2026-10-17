import type { AvailabilityDisplay } from '../types/availability'
import { formatClockTime, formatDurationMinutes } from '../utils/time'

type AvailabilitySummaryProps = {
  display: AvailabilityDisplay
  variant?: 'card' | 'detail'
}

export function availabilityStatusLabel(display: AvailabilityDisplay): string {
  if (display.kind === 'ready') {
    if (display.availability.status !== 'available') return 'Unavailable'

    const minutes = display.availability.availableDurationMinutes
    if (minutes !== undefined && minutes <= 15) return 'Ending soon'
    if (minutes !== undefined && minutes < 60) return 'Limited time'
    return 'Plenty of time'
  }

  if (display.kind === 'no-time') {
    return 'Time not selected'
  }

  if (display.kind === 'missing') {
    return 'No schedule'
  }

  return 'No time selected'
}

export function availabilityStatusClass(display: AvailabilityDisplay): string {
  if (display.kind === 'ready' && display.availability.status === 'available') {
    const minutes = display.availability.availableDurationMinutes
    if (minutes !== undefined && minutes <= 15) {
      return 'room-card__availability is-critical'
    }
    if (minutes !== undefined && minutes < 60) {
      return 'room-card__availability is-limited'
    }
    return 'room-card__availability'
  }

  if (display.kind === 'ready') {
    return 'room-card__availability is-unavailable'
  }

  return 'room-card__availability is-unknown'
}

export function availabilityToneClass(display: AvailabilityDisplay): string {
  if (display.kind !== 'ready') return 'is-unknown'
  if (display.availability.status !== 'available') return 'is-unavailable'

  const minutes = display.availability.availableDurationMinutes
  if (minutes !== undefined && minutes <= 15) return 'is-critical'
  if (minutes !== undefined && minutes < 60) return 'is-limited'
  return 'is-available'
}

function AvailabilitySummary({
  display,
  variant = 'card',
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

      {(display.kind === 'ready' || display.kind === 'missing') && variant === 'detail' && (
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
        availability.availableDurationMinutes === undefined &&
        availability.nextClassStart !== null && (
          <p className="availability-summary__missing">Remaining time is not listed.</p>
        )}

      {availability?.nextClassStart === null && (
        <p className="availability-summary__detail">Free for the rest of the day.</p>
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

      {display.kind === 'no-time' && (
        <p className="availability-summary__missing">
          Choose a time to calculate availability for {display.dayLabel}.
        </p>
      )}

    </div>
  )
}

export default AvailabilitySummary
