import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import { AuthProvider } from '../state/auth'
import { StudentWorkflowProvider } from '../state/studentWorkflow'

function renderApp(path: string) {
  return render(
    <AuthProvider>
      <StudentWorkflowProvider>
        <MemoryRouter initialEntries={[path]}>
          <App />
        </MemoryRouter>
      </StudentWorkflowProvider>
    </AuthProvider>,
  )
}

const filters = {
  buildings: ['North Building', 'West Building', 'Thomas Hunter Hall'],
  floors: ['2', '3'],
  floorsByBuilding: {
    'North Building': ['2'],
    'West Building': ['3'],
    'Thomas Hunter Hall': [],
  },
  days: [
    { value: 'monday', label: 'Monday' },
    { value: 'tuesday', label: 'Tuesday' },
    { value: 'wednesday', label: 'Wednesday' },
    { value: 'thursday', label: 'Thursday' },
    { value: 'friday', label: 'Friday' },
    { value: 'saturday', label: 'Saturday' },
    { value: 'sunday', label: 'Sunday' },
  ],
  metadata: {
    term: '2026 Fall Term',
    totalSections: 846,
    totalRooms: 218,
    coverageStartDate: '2026-08-28',
    coverageEndDate: '2026-12-21',
    coverageNote: 'Availability is based on the 2026 Fall Term course schedule.',
  },
}

const signedInUser = {
  _id: 'student-1',
  name: 'Ada Lovelace',
  email: 'ada@myhunter.cuny.edu',
  role: 'student' as const,
  status: 'active' as const,
}

function jsonResponse(body: unknown) {
  const text = async () => JSON.stringify(body)
  return { ok: true, status: 200, json: async () => body, text } as Response
}

beforeEach(() => {
  localStorage.setItem('auth_token', 'test-token')
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url === '/api/auth/me') return jsonResponse(signedInUser)
      if (url === '/api/availability/filters') return jsonResponse(filters)

      const query = new URL(url, 'http://localhost').searchParams
      const floor = query.get('floor')
      const results = [
        {
          roomId: 'n-201',
          room: 'N-201',
          building: 'North Building',
          floor: '2',
          availableForMinutes: 90,
          availableUntil: '16:00',
        },
        ...(floor
          ? []
          : [{
              roomId: 'n-205',
              room: 'N-205',
              building: 'North Building',
              floor: '3',
              availableForMinutes: null,
              availableUntil: null,
            }]),
      ]
      return jsonResponse({ results, metadata: filters.metadata })
    }),
  )
})

afterEach(() => {
  localStorage.clear()
  vi.unstubAllGlobals()
})

async function searchNorthAtTwo() {
  const user = userEvent.setup()
  renderApp('/spaces')
  await screen.findByRole('option', { name: 'North Building' })
  await user.selectOptions(screen.getByLabelText('Building'), 'North Building')
  await user.selectOptions(screen.getByLabelText('Day'), 'monday')
  fireEvent.change(screen.getByLabelText('Time'), { target: { value: '14:00' } })
  await user.click(screen.getByRole('button', { name: 'Find Spaces' }))
  return user
}

describe('student workflow', () => {
  it('keeps invalid search errors and does not show rooms', async () => {
    const user = userEvent.setup()
    renderApp('/spaces')
    await screen.findByRole('option', { name: 'North Building' })

    await user.click(screen.getByRole('button', { name: 'Find Spaces' }))

    expect(screen.getByText('Please select a building.')).toBeInTheDocument()
    expect(screen.getByLabelText('Day')).not.toHaveValue('')
    expect(screen.queryByText(/N-201/)).not.toBeInTheDocument()
  })

  it('clears the previous results when the building changes, then opens the matching room', async () => {
    const user = await searchNorthAtTwo()

    expect(screen.getByRole('link', { name: /N-201/ })).toBeInTheDocument()
    expect(screen.getByText('Available for 1 hour 30 minutes')).toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('Building'), 'West Building')
    expect(screen.queryByText('Available for 1 hour 30 minutes')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Floor')).toHaveValue('')

    await user.selectOptions(screen.getByLabelText('Building'), 'North Building')
    await user.selectOptions(screen.getByLabelText('Floor'), '2')
    await user.click(screen.getByRole('button', { name: 'Find Spaces' }))

    expect(screen.getByRole('link', { name: /N-201/ })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /N-205/ })).not.toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: /N-201/ }))
    expect(screen.getByRole('heading', { name: 'N-201' })).toBeInTheDocument()
    expect(screen.getByText('North Building')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Availability' })).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: 'Back to results' }))
    expect(screen.getByLabelText('Building')).toHaveValue('North Building')
    expect(screen.getByLabelText('Floor')).toHaveValue('2')
    expect(screen.getByText('Available for 1 hour 30 minutes')).toBeInTheDocument()
  })

  it('adds a favorite from results and removes it from the saved page', async () => {
    const user = await searchNorthAtTwo()

    await user.click(screen.getByRole('button', { name: 'Save room N-201' }))
    await user.click(screen.getByRole('button', { name: 'Remove room N-201 from saved spaces' }))
    expect(screen.getByRole('button', { name: 'Save room N-201' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )

    await user.click(screen.getByRole('button', { name: 'Save room N-201' }))
    await user.click(screen.getByRole('link', { name: 'Saved spaces' }))
    expect(screen.getByRole('link', { name: /N-201/ })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Remove room N-201 from saved spaces' }))
    expect(screen.getByRole('heading', { name: 'No saved spaces yet.' })).toBeInTheDocument()
  })
})
