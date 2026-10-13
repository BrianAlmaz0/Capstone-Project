import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { StudentWorkflowProvider } from '../state/studentWorkflow'
import type { RoomResult } from '../types/room'
import RoomCard from './RoomCard'

const room: RoomResult = {
  id: 'n-205',
  roomName: 'N-205',
  building: 'North Building',
  floor: null,
}

function renderCard() {
  return render(
    <StudentWorkflowProvider>
      <MemoryRouter>
        <RoomCard room={room} availabilityDisplay={{ kind: 'no-selection' }} />
      </MemoryRouter>
    </StudentWorkflowProvider>,
  )
}

describe('room card', () => {
  it('shows a missing floor and links to that room', () => {
    renderCard()

    expect(screen.getByText('Floor not listed')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /N-205/ })).toHaveAttribute(
      'href',
      '/spaces/rooms/n-205',
    )
  })

  it('adds and removes a favorite without losing the room link', async () => {
    const user = userEvent.setup()
    renderCard()

    await user.click(screen.getByRole('button', { name: 'Save room N-205' }))
    expect(screen.getByRole('button', { name: 'Remove room N-205 from saved spaces' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )

    await user.click(screen.getByRole('button', { name: 'Remove room N-205 from saved spaces' }))
    expect(screen.getByRole('button', { name: 'Save room N-205' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
  })
})
