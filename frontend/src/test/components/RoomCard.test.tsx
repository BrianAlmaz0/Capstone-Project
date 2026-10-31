import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { StudentWorkflowProvider } from '../../state/studentWorkflow'
import type { RoomResult } from '../../types/room'
import RoomCard from '../../components/RoomCard'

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

  it('shows the room schedule with class and instructor details', () => {
    const scheduledRoom: RoomResult = {
      ...room,
      schedule: [{
        classNumber: '10002',
        subjectCode: 'CSCI',
        subjectName: 'Computer Science',
        courseTopic: 'Software Engineering',
        section: '01-LEC Regular',
        instructors: ['Ada Lovelace'],
        startTime: '14:30',
        endTime: '15:45',
        state: 'upcoming',
      }],
    }

    render(
      <StudentWorkflowProvider>
        <MemoryRouter>
          <RoomCard room={scheduledRoom} availabilityDisplay={{ kind: 'no-selection' }} />
        </MemoryRouter>
      </StudentWorkflowProvider>,
    )

    expect(screen.getByText('CSCI — Software Engineering')).toBeInTheDocument()
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument()
    expect(screen.queryByText(/Class #10002/)).not.toBeInTheDocument()
  })

  it('hides schedule details when the room is free for the rest of the day', () => {
    const scheduledRoom: RoomResult = {
      ...room,
      schedule: [{
        classNumber: '10001',
        subjectCode: 'CSCI',
        subjectName: 'Computer Science',
        courseTopic: 'Morning Class',
        section: '01-LEC Regular',
        instructors: ['Grace Hopper'],
        startTime: '09:00',
        endTime: '10:00',
        state: 'past',
      }],
    }

    render(
      <StudentWorkflowProvider>
        <MemoryRouter>
          <RoomCard
            room={scheduledRoom}
            availabilityDisplay={{
              kind: 'ready',
              dayLabel: 'Monday',
              timeLabel: '2:00 PM',
              availability: { status: 'available', nextClassStart: null },
            }}
          />
        </MemoryRouter>
      </StudentWorkflowProvider>,
    )

    expect(screen.getByText('Free for the rest of the day.')).toBeInTheDocument()
    expect(screen.queryByText('Today’s classes')).not.toBeInTheDocument()
    expect(screen.queryByText('Morning Class')).not.toBeInTheDocument()
  })
})
