import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect, vi } from 'vitest'
import { CheckinsProvider, CheckinCount } from '../state/checkins'
import RoomCheckin, { ActiveCheckin } from './RoomCheckin'

vi.mock('../state/auth', () => ({ useAuth: () => ({ user: { _id: 'student' }, token: 'token' }) }))

type SetupExtras = { isClosed?: boolean; leaveError?: string }
function setup(
  count = 4,
  checkedIn = true,
  currentMaxMinutes = 60,
  futureMaxMinutes = 120,
  extras: SetupExtras = {},
) {
  let mine: null | { roomId: string; endsAt: string } = checkedIn ? { roomId: 'room', endsAt: new Date(Date.now() + 3600000).toISOString() } : null
  let plans: Array<{ id: string; roomId: string; startsAt: string; endsAt: string }> = []
  const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
    let result: unknown = null
    if (url === '/api/plans/mine' && options?.method === 'POST') {
      const body = JSON.parse(String(options.body)); result = { id: 'plan-1', roomId: body.roomId, startsAt: '2026-11-02T12:00:00.000Z', endsAt: '2026-11-02T12:30:00.000Z' }; plans = [result as typeof plans[number]]
    } else if (url === '/api/plans/mine') result = plans
    else if (url.startsWith('/api/plans/day/')) result = {
      date: '2026-11-02', openTime: '07:00', closeTime: '23:00',
      minDurationMinutes: 15, maxDurationMinutes: 180, classes: [],
    }
    else if (url.startsWith('/api/plans/window/')) result = { startsAt: '2026-11-02T12:00:00.000Z', maxMinutes: futureMaxMinutes, nextClass: null }
    else if (url.startsWith('/api/plans/room/')) result = { count: 2 }
    else if (url.endsWith('/counts')) result = { room: count }
    else if (url.includes('/window/')) {
      result = {
        maxMinutes: currentMaxMinutes,
        nextClass: { startTime: '15:00' },
        isClosed: extras.isClosed ?? false,
      }
    }
    else if (options?.method === 'PUT') {
      mine = { roomId: 'room', endsAt: new Date(Date.now() + 1800000).toISOString() }; count++; result = mine
    } else if (options?.method === 'DELETE' && extras.leaveError) {
      return new Response(JSON.stringify({ error: extras.leaveError }), { status: 429 })
    } else if (options?.method === 'DELETE') { mine = null; count--; return new Response(null, { status: 204 }) }
    else result = mine
    return new Response(JSON.stringify(result), { status: 200 })
  })
  vi.stubGlobal('fetch', fetcher)
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
  Element.prototype.setPointerCapture = vi.fn()
  Element.prototype.releasePointerCapture = vi.fn()
  render(<MemoryRouter initialEntries={['/spaces']}><CheckinsProvider><RoomCheckin roomId="room" /><ActiveCheckin /></CheckinsProvider></MemoryRouter>)
  return fetcher
}

async function selectTomorrowRange(startX = 180, endX = 240) {
  const dayButtons = within(screen.getByRole('group', { name: 'Choose a day' })).getAllByRole('button')
  await userEvent.click(dayButtons[1])
  const track = await screen.findByRole('group', { name: /Daily time range/ })
  vi.spyOn(track, 'getBoundingClientRect').mockReturnValue({
    x: 0, y: 0, left: 0, top: 0, right: 960, bottom: 56, width: 960, height: 56,
    toJSON: () => ({}),
  })
  fireEvent.pointerDown(track, { pointerId: 1, button: 0, clientX: startX })
  fireEvent.pointerMove(track, { pointerId: 1, buttons: 1, clientX: endX })
  fireEvent.pointerUp(track, { pointerId: 1, button: 0, clientX: endX })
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
    await waitFor(() => expect(screen.getByRole('button', { name: 'Check in' })).toBeEnabled())
    await userEvent.click(screen.getByRole('button', { name: 'Check in' }))
    await userEvent.click(screen.getByRole('button', { name: /Check in now.*Add yourself/ }))
    expect(screen.getByRole('button', { name: '90 min' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Check in now' }))
    expect(await screen.findByText('Only you are checked in')).toBeInTheDocument()
    expect(fetcher).toHaveBeenCalledWith('/api/checkins/mine', expect.objectContaining({ method: 'PUT', body: JSON.stringify({ roomId: 'room', durationMinutes: 30 }) }))
  })
  it('creates a future plan without increasing the live check-in count', async () => {
    const fetcher = setup(0, false)
    await userEvent.click(await screen.findByRole('button', { name: 'Check in' }))
    await userEvent.click(screen.getByRole('button', { name: /Choose a later time.*Pick a day/ }))
    await selectTomorrowRange()
    expect(await screen.findByText('2 students are planning to be here')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Save later check-in' }))
    await waitFor(() => expect(fetcher).toHaveBeenCalledWith('/api/plans/mine', expect.objectContaining({ method: 'POST' })))
    expect(screen.getByText('No students checked in yet')).toBeInTheDocument()
    expect(await screen.findByText('Your upcoming plans')).toBeInTheDocument()
  })
  it('can start a later-time range with the keyboard', async () => {
    setup(0, false)
    await userEvent.click(await screen.findByRole('button', { name: 'Check in' }))
    await userEvent.click(screen.getByRole('button', { name: /Choose a later time.*Pick a day/ }))
    const dayButtons = within(screen.getByRole('group', { name: 'Choose a day' })).getAllByRole('button')
    await userEvent.click(dayButtons[1])
    const track = await screen.findByRole('group', { name: /Daily time range/ })
    track.focus()
    await userEvent.keyboard('{Enter}')
    expect(screen.getByRole('slider', { name: 'Session start time' })).toHaveAttribute('aria-valuetext', '7:00 AM')
    expect(screen.getByRole('slider', { name: 'Session end time' })).toHaveAttribute('aria-valuetext', '7:30 AM')
  })
  it('disables both workflows when the class schedule marks the selected time unavailable', async () => {
    setup(0, false, 0, 0)
    await userEvent.click(await screen.findByRole('button', { name: 'Check in' }))
    expect(screen.getByRole('button', { name: /Check in now.*Add yourself/ })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: /Choose a later time.*Pick a day/ }))
    await selectTomorrowRange()
    expect(await screen.findByText(/class is scheduled in the room/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save later check-in' })).toBeDisabled()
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
    const fetcher = setup(4, true, 180)
    await screen.findByRole('timer')
    await userEvent.click(screen.getByRole('button', { name: 'Add time' }))
    await screen.findByText(/You can add up to/)
    await userEvent.click(screen.getByRole('button', { name: 'Confirm added time' }))
    await waitFor(() => expect(fetcher).toHaveBeenCalledWith('/api/checkins/mine', expect.objectContaining({ method: 'PUT', body: JSON.stringify({ roomId: 'room', durationMinutes: 75 }) })))
  })
  it('warns about a selected range below 15 minutes and blocks saving', async () => {
    setup(0, false, 60, 10)
    await userEvent.click(await screen.findByRole('button', { name: 'Check in' }))
    await userEvent.click(screen.getByRole('button', { name: /Choose a later time.*Pick a day/ }))
    await selectTomorrowRange(180, 190)
    const message = 'Choose a range of at least 15 minutes.'
    expect(await screen.findByText(message)).toBeInTheDocument()
    expect(screen.queryByRole('spinbutton', { name: 'Planned duration in minutes' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save later check-in' })).toBeDisabled()
  })
  it('tells the student how many minutes can be added', async () => {
    setup(4, true, 75)
    await userEvent.click(await screen.findByRole('button', { name: 'Add time' }))
    expect(await screen.findByText(/You can add up to 15 more minutes/)).toBeInTheDocument()
    expect(screen.getByRole('spinbutton', { name: 'Add minutes' })).toHaveAttribute('max', '15')
  })
  it('disables adding time when the room cannot be extended', async () => {
    setup(4, true, 60)
    await userEvent.click(await screen.findByRole('button', { name: 'Add time' }))
    expect(await screen.findByText(/can’t be extended/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Confirm added time' })).toBeDisabled()
  })
  it('shows the real error when checking out fails', async () => {
    setup(4, true, 60, 120, { leaveError: 'Too many requests. Please wait a minute.' })
    await userEvent.click(await screen.findByRole('button', { name: 'Check out' }))
    expect(await screen.findByText('Too many requests. Please wait a minute.')).toBeInTheDocument()
  })
  it('explains the opening hours and disables check in now when closed', async () => {
    setup(0, false, 0, 120, { isClosed: true })
    await userEvent.click(await screen.findByRole('button', { name: 'Check in' }))
    expect(screen.getByRole('button', { name: /Check in now.*Add yourself/ })).toBeDisabled()
    const message = 'Check-ins are available from 7:00 AM to 11:00 PM.'
    expect(screen.getByText(message)).toBeInTheDocument()
    expect(screen.queryByText(/class is in progress/)).not.toBeInTheDocument()
  })
  it('mentions 11:00 PM instead of midnight', async () => {
    setup(0, false)
    await userEvent.click(await screen.findByRole('button', { name: 'Check in' }))
    await userEvent.click(screen.getByRole('button', { name: /Check in now.*Add yourself/ }))
    expect(await screen.findByText(/before the next class or 11:00 PM/)).toBeInTheDocument()
  })
  it('recomputes the day list when the dialog opens', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-01T15:00:00Z') })
    setup(0, false)
    vi.setSystemTime(new Date('2026-11-03T15:00:00Z'))
    await userEvent.click(await screen.findByRole('button', { name: 'Check in' }))
    await userEvent.click(screen.getByRole('button', { name: /Choose a later time.*Pick a day/ }))
    const days = within(screen.getByRole('group', { name: 'Choose a day' })).getAllByRole('button')
    expect(days[0]).toHaveTextContent('Nov 3')
    vi.useRealTimers()
  })
  it('does not refetch the later-time window when the current window refreshes', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const fetcher = setup(0, false)
      await userEvent.click(await screen.findByRole('button', { name: 'Check in' }))
      await userEvent.click(screen.getByRole('button', { name: /Choose a later time.*Pick a day/ }))
      await selectTomorrowRange()
      await screen.findByText('2 students are planning to be here')
      const callsTo = (prefix: string) => fetcher.mock.calls
        .filter(([url]) => url.startsWith(prefix))
        .length
      const planWindowsBefore = callsTo('/api/plans/window/')
      const currentWindowsBefore = callsTo('/api/checkins/window/')
      await vi.advanceTimersByTimeAsync(15_000)
      await waitFor(() => {
        expect(callsTo('/api/checkins/window/')).toBeGreaterThan(currentWindowsBefore)
      })
      // Let React apply the refreshed window and run any effects that depend on it.
      await act(async () => { await vi.advanceTimersByTimeAsync(100) })
      expect(callsTo('/api/plans/window/')).toBe(planWindowsBefore)
    } finally {
      vi.useRealTimers()
    }
  })
})
