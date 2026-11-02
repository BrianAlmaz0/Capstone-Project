import type { AvailabilityDisplay } from '../types/availability'
import { availabilityStatusLabel } from '../utils/availabilityStatus'
import { formatClockTime, formatDurationMinutes } from '../utils/time'

type AvailabilitySummaryProps = {
  display: AvailabilityDisplay
  variant?: 'card' | 'detail'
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
