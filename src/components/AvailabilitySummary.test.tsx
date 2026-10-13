import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import AvailabilitySummary from './AvailabilitySummary'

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

    expect(screen.getByText('No later class is listed.')).toBeInTheDocument()
    expect(screen.getByText('Remaining time is not listed.')).toBeInTheDocument()

    rerender(
      <AvailabilitySummary
        display={{ kind: 'missing', dayLabel: 'Monday', timeLabel: '10:30 AM' }}
      />,
    )

    expect(screen.getByText(/Schedule information is unavailable/)).toBeInTheDocument()
    expect(screen.queryByText('Available')).not.toBeInTheDocument()
  })
})
