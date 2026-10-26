import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { MOCK_ROOM_RESULTS } from '../../data/mockRooms'
import type { SearchCriteria } from '../../state/studentWorkflow'
import RoomResults from '../../components/RoomResults'

const criteria: SearchCriteria = {
  building: 'North Building',
  day: 'monday',
  time: '14:00',
  floor: '',
}

describe('room results states', () => {
  it('shows an empty floor match separately from a building with no rooms', () => {
    const { rerender } = render(
      <RoomResults
        rooms={[]}
        criteria={{ ...criteria, floor: '9' }}
        availabilityByRoomId={{}}
        resultStatus="no-match"
      />,
    )

    expect(screen.getByRole('status').textContent).toMatch(/No rooms match this search/)
    expect(screen.getByRole('status').textContent).not.toMatch(/request failed/i)

    rerender(
      <RoomResults
        rooms={[]}
        criteria={{ ...criteria, building: 'Thomas Hunter Hall' }}
        availabilityByRoomId={{}}
        resultStatus="source-empty"
      />,
    )

    expect(screen.getByRole('status').textContent).toMatch(/Room data is unavailable/)
  })

  it('shows a failed request without falling back to sample rooms', () => {
    render(
      <RoomResults
        rooms={MOCK_ROOM_RESULTS}
        criteria={criteria}
        availabilityByRoomId={{}}
        resultStatus="failed"
        failureMessage="The schedule service did not respond."
      />,
    )

    expect(screen.getByRole('alert')).toHaveTextContent('The schedule service did not respond.')
    expect(screen.queryByText(/N-201/)).not.toBeInTheDocument()
  })
})
