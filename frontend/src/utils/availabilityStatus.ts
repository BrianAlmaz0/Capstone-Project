import type { AvailabilityDisplay } from '../types/availability'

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
