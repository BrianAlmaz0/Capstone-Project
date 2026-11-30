import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import RoomDetailsPage from '../../pages/RoomDetailsPage'
import { AuthProvider } from '../../state/auth'
import { CheckinsProvider } from '../../state/checkins'
import { StudentWorkflowProvider } from '../../state/studentWorkflow'

const roomPayload = { _id: 'room-1', room: 'HN 1000', building: 'North Building', floor: '1' }

function jsonResponse(body: unknown, ok = true) {
  const text = async () => JSON.stringify(body)
  return { ok, status: ok ? 200 : 404, json: async () => body, text } as Response
}

function stubFetch(roomRequest: Promise<Response>) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      if (String(input) === '/api/rooms/room-1') return roomRequest
      return jsonResponse([])
    }),
  )
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/spaces/rooms/room-1']}>
      <AuthProvider>
        <StudentWorkflowProvider>
          <CheckinsProvider>
            <Routes>
              <Route path="/spaces/rooms/:roomId" element={<RoomDetailsPage />} />
            </Routes>
          </CheckinsProvider>
        </StudentWorkflowProvider>
      </AuthProvider>
    </MemoryRouter>,
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('RoomDetailsPage lookup', () => {
  it('shows a loading message, not the unavailable message, while fetching', async () => {
    stubFetch(new Promise<Response>(() => {}))
    renderPage()

    expect(await screen.findByText('Loading room…')).toHaveAttribute('role', 'status')
    expect(screen.queryByText('This room is unavailable.')).not.toBeInTheDocument()
  })

  it('shows the unavailable message after a 404', async () => {
    stubFetch(Promise.resolve(jsonResponse({}, false)))
    renderPage()

    expect(await screen.findByText('This room is unavailable.')).toBeInTheDocument()
    expect(screen.queryByText('Loading room…')).not.toBeInTheDocument()
  })

  it('shows the room after a 200', async () => {
    stubFetch(Promise.resolve(jsonResponse(roomPayload)))
    renderPage()

    expect(await screen.findByText('HN 1000')).toBeInTheDocument()
    expect(screen.queryByText('This room is unavailable.')).not.toBeInTheDocument()
  })
})
