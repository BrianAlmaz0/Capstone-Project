import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect, vi } from 'vitest'
import { CheckinsProvider, CheckinCount } from '../state/checkins'
import RoomCheckin, { ActiveCheckin } from './RoomCheckin'

vi.mock('../state/auth', () => ({ useAuth: () => ({ user: { _id: 'student' }, token: 'token' }) }))

function setup(count = 4, checkedIn = true) {
  let mine: null | { roomId: string; endsAt: string } = checkedIn ? { roomId: 'room', endsAt: new Date(Date.now() + 3600000).toISOString() } : null
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    let result: unknown = null
    if (url.endsWith('/counts')) result = { room: count }
    else if (url.includes('/window/')) result = { maxMinutes: 60, nextClass: { startTime: '15:00' } }
    else if (options?.method === 'PUT') {
      mine = { roomId: 'room', endsAt: new Date(Date.now() + 1800000).toISOString() }; count++; result = mine
    } else if (options?.method === 'DELETE') { mine = null; count--; return new Response(null, { status: 204 }) }
    else result = mine
    return new Response(JSON.stringify(result), { status: 200 })
  })
  vi.stubGlobal('fetch', fetcher)
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
  render(<MemoryRouter initialEntries={['/spaces']}><CheckinsProvider><RoomCheckin roomId="room" /><ActiveCheckin /></CheckinsProvider></MemoryRouter>)
  return fetcher
}
describe('room check-ins', () => {
  it('excludes the current student from other-student counts and supports early checkout', async () => {
    setup()
    expect(await screen.findByText('You + 3 other students checked in')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Check out' }))
    expect(await screen.findByText('3 students checked in')).toBeInTheDocument()
  })
  it('shows only you when the room has one check-in', async () => {
    setup(1)
    expect(await screen.findByText('Only you are checked in')).toBeInTheDocument()
  })
  it('submits a duration and disables preset durations exceeding the class limit', async () => {
    const fetcher = setup(0, false)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Check in here' })).toBeEnabled())
    await userEvent.click(screen.getByRole('button', { name: 'Check in here' }))
    expect(screen.getByRole('button', { name: '90 min' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Confirm check-in' }))
    expect(await screen.findByText('Only you are checked in')).toBeInTheDocument()
    expect(fetcher).toHaveBeenCalledWith('/api/checkins/mine', expect.objectContaining({ method: 'PUT', body: JSON.stringify({ roomId: 'room', durationMinutes: 30 }) }))
  })
  it('does not present unavailable counts as zero', () => {
    render(<CheckinCount roomId="room" />)
    expect(screen.getByText('Check-in count unavailable')).toBeInTheDocument()
  })
  it('counts down in seconds and opens add-time controls from the bar', async () => {
    setup()
    const timer = await screen.findByRole('timer')
    const initial = timer.textContent
    await waitFor(() => expect(timer.textContent).not.toBe(initial), { timeout: 2500 })
    await userEvent.click(screen.getByRole('button', { name: /Currently checked in/ }))
    expect(screen.getByRole('spinbutton', { name: 'Add minutes' })).toHaveValue(15)
    expect(screen.getByRole('button', { name: 'Confirm added time' })).toBeInTheDocument()
  })
  it('adds to the remaining time from the bottom bar', async () => {
    const fetcher = setup()
    await screen.findByRole('timer')
    await userEvent.click(screen.getByRole('button', { name: 'Add time' }))
    await userEvent.click(screen.getByRole('button', { name: 'Confirm added time' }))
    await waitFor(() => expect(fetcher).toHaveBeenCalledWith('/api/checkins/mine', expect.objectContaining({ method: 'PUT', body: JSON.stringify({ roomId: 'room', durationMinutes: 75 }) })))
  })
})
