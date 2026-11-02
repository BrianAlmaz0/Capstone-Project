import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import AvailabilitySummary from '../../components/AvailabilitySummary'
import {
  availabilityStatusClass,
  availabilityStatusLabel,
  availabilityToneClass,
} from '../../utils/availabilityStatus'

describe('availability display', () => {
  it('shows duration and the next class when both are provided', () => {
    render(
      <AvailabilitySummary
        display={{
          kind: 'ready',
          dayLabel: 'Monday',
          timeLabel: '2:00 PM',
          availability: {
            status: 'available',
            availableDurationMinutes: 90,
            nextClassStart: '16:00',
          },
        }}
      />,
    )

    expect(screen.getByText('Available for 1 hour 30 minutes')).toBeInTheDocument()
    expect(screen.getByText(/Next class:/)).toHaveTextContent('4:00 PM')
  })

  it('shows an unavailable room without inventing a duration', () => {
    render(
      <AvailabilitySummary
        display={{
          kind: 'ready',
          dayLabel: 'Monday',
          timeLabel: '2:00 PM',
          availability: { status: 'unavailable', nextClassStart: '15:30' },
        }}
      />,
    )

    expect(screen.queryByText(/Available for/)).not.toBeInTheDocument()
    expect(screen.getByText(/Next class:/)).toHaveTextContent('3:30 PM')
  })

  it('says when a sample has no later class and when the schedule is missing', () => {
    const { rerender } = render(
      <AvailabilitySummary
        display={{
          kind: 'ready',
          dayLabel: 'Monday',
          timeLabel: '9:00 AM',
          availability: { status: 'available', nextClassStart: null },
        }}
      />,
    )

    expect(screen.getByText('Free for the rest of the day.')).toBeInTheDocument()
    expect(screen.queryByText('Remaining time is not listed.')).not.toBeInTheDocument()

    rerender(
      <AvailabilitySummary
        display={{ kind: 'missing', dayLabel: 'Monday', timeLabel: '10:30 AM' }}
      />,
    )

    expect(screen.getByText(/Schedule information is unavailable/)).toBeInTheDocument()
    expect(screen.queryByText('Available')).not.toBeInTheDocument()
  })

  it('explains that time is optional for search but needed for availability', () => {
    render(
      <AvailabilitySummary display={{ kind: 'no-time', dayLabel: 'Tuesday' }} />,
    )

    expect(screen.getByText('Choose a time to calculate availability for Tuesday.')).toBeInTheDocument()
  })

  it('uses green, yellow, and red urgency levels at the requested boundaries', () => {
    const display = (minutes: number): Parameters<typeof availabilityStatusClass>[0] => ({
      kind: 'ready',
      dayLabel: 'Monday',
      timeLabel: '2:00 PM',
      availability: {
        status: 'available',
        availableDurationMinutes: minutes,
        nextClassStart: '15:00',
      },
    })

    expect(availabilityStatusClass(display(60))).toBe('room-card__availability')
    expect(availabilityStatusLabel(display(60))).toBe('Plenty of time')
    expect(availabilityToneClass(display(60))).toBe('is-available')
    expect(availabilityStatusClass(display(59))).toContain('is-limited')
    expect(availabilityStatusLabel(display(59))).toBe('Limited time')
    expect(availabilityToneClass(display(16))).toBe('is-limited')
    expect(availabilityStatusClass(display(15))).toContain('is-critical')
    expect(availabilityStatusLabel(display(15))).toBe('Ending soon')
    expect(availabilityToneClass(display(1))).toBe('is-critical')
  })
})
