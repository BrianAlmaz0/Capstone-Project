import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../state/auth'
import { CheckinCount, checkinRequest, useCheckins } from '../state/checkins'

export function localEnd(value: string) {
  return new Date(value).toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' })
}

type SessionWindow = { startsAt?: string; maxMinutes: number; nextClass: { startTime: string } | null }
type PlannedSession = { id: string; roomId: string; startsAt: string; endsAt: string }

const timeSlots = Array.from({ length: 32 }, (_, index) => {
  const minutes = 7 * 60 + index * 30
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
})

function newYorkNow() {
  const values = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts().map(({ type, value }) => [type, value]))
  return { date: `${values.year}-${values.month}-${values.day}`, minutes: Number(values.hour) * 60 + Number(values.minute) }
}

function nextSevenDays() {
  const now = newYorkNow()
  const [year, month, day] = now.date.split('-').map(Number)
  const start = Date.UTC(year, month - 1, day, 12)
  return Array.from({ length: 7 }, (_, index) => {
    const value = new Date(start + index * 86_400_000)
    const date = `${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2, '0')}-${String(value.getUTCDate()).padStart(2, '0')}`
    return { date, day: value.toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short' }), label: value.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' }) }
  })
}

function displaySlot(value: string) {
  const [hour, minute] = value.split(':').map(Number)
  return new Date(Date.UTC(2020, 0, 1, hour, minute)).toLocaleTimeString('en-US', { timeZone: 'UTC', hour: 'numeric', minute: '2-digit' })
}

async function planRequest(path: string, token: string, options: RequestInit = {}) {
  const response = await fetch(`/api/plans${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...options.headers },
  })
  const data = response.status === 204 ? null : await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data?.error || 'The study plan could not be saved.')
  return data
}

export default function RoomCheckin({ roomId }: { roomId: string }) {
  const { user, token } = useAuth()
  const state = useCheckins()
  const dialog = useRef<HTMLDialogElement>(null)
  const days = nextSevenDays()
  const [workflowStep, setWorkflowStep] = useState<'choice' | 'now' | 'later'>('choice')
  const [minutes, setMinutes] = useState(30)
  const [currentWindow, setCurrentWindow] = useState<SessionWindow | null>(null)
  const [selectedDate, setSelectedDate] = useState(days[0].date)
  const [selectedTime, setSelectedTime] = useState('now')
  const [selectedWindow, setSelectedWindow] = useState<SessionWindow | null>(null)
  const [plannedCount, setPlannedCount] = useState(0)
  const [plans, setPlans] = useState<PlannedSession[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let live = true
    setCurrentWindow(null)
    const load = () => checkinRequest(`/window/${encodeURIComponent(roomId)}`).then(data => { if (live) setCurrentWindow(data) }).catch(() => { if (live) setCurrentWindow(null) })
    void load()
    const timer = setInterval(() => { void load() }, 15000)
    return () => { live = false; clearInterval(timer) }
  }, [roomId])
  const loadPlans = async () => {
    if (!token) return
    const data = await planRequest('/mine', token)
    setPlans((data as PlannedSession[]).filter(item => item.roomId === roomId))
  }
  useEffect(() => {
    if (!token) return
    void loadPlans().catch(() => {})
  }, [roomId, token])
  useEffect(() => {
    if (selectedTime === 'now') {
      setSelectedWindow(currentWindow)
      setPlannedCount(0)
      return
    }
    let live = true
    setSelectedWindow(null)
    const query = `date=${encodeURIComponent(selectedDate)}&time=${encodeURIComponent(selectedTime)}`
    fetch(`/api/plans/window/${encodeURIComponent(roomId)}?${query}`)
      .then(async response => {
        const data = await response.json()
        if (!response.ok) throw new Error(data?.error || 'That time could not be loaded.')
        if (!live) return
        setSelectedWindow(data)
        return fetch(`/api/plans/room/${encodeURIComponent(roomId)}/count?at=${encodeURIComponent(data.startsAt)}`)
      })
      .then(response => response?.ok ? response.json() : { count: 0 })
      .then(data => { if (live && data) setPlannedCount(data.count || 0) })
      .catch(e => { if (live) setError(e instanceof Error ? e.message : 'That time could not be loaded.') })
    return () => { live = false }
  }, [roomId, selectedDate, selectedTime, currentWindow])
  useEffect(() => {
    if (selectedWindow?.maxMinutes && minutes > selectedWindow.maxMinutes) {
      setMinutes(Math.min(30, selectedWindow.maxMinutes))
    }
  }, [selectedWindow?.maxMinutes, minutes])
  if (!state) return null
  const own = state.mine?.roomId === roomId
  const selectedDay = days.find(item => item.date === selectedDate)
  const firstTodayFutureTime = timeSlots.find(value => {
    const slotMinutes = Number(value.slice(0, 2)) * 60 + Number(value.slice(3))
    return slotMinutes > newYorkNow().minutes + 5
  })
  const openDialog = () => {
    setError(''); setWorkflowStep('choice'); setSelectedDate(days[0].date); setSelectedTime('now')
    setMinutes(Math.min(30, currentWindow?.maxMinutes || 30)); dialog.current?.showModal()
  }
  const chooseLater = () => {
    setWorkflowStep('later'); setError('')
    if (firstTodayFutureTime) {
      setSelectedDate(days[0].date); setSelectedTime(firstTodayFutureTime)
    } else {
      setSelectedDate(days[1].date); setSelectedTime('07:00')
    }
    setMinutes(30)
  }
  return <section className="room-checkin">
    <h2>Use this room</h2>
    <CheckinCount roomId={roomId} />
    <p>Check in now so others can see live activity, or plan a future study session. Plans do not reserve a room.</p>
    {currentWindow?.nextClass && <p>Next class today: {currentWindow.nextClass.startTime}</p>}
    {!user ? <Link to="/login">Log in to check in</Link> : <button onClick={openDialog}>Check in</button>}
    {currentWindow && !currentWindow.maxMinutes && <p>A class is happening now or begins too soon for a live check-in.</p>}
    {!currentWindow && <p>Current schedule could not be loaded. Future times may still be available.</p>}
    {own && <p>You’re checked in until {localEnd(state.mine!.endsAt)}.</p>}
    {plans.length > 0 && <div className="planned-sessions" aria-label="Your planned sessions in this room">
      <h3>Your upcoming plans</h3>
      {plans.map(plan => {
        const arrivalOpen = Date.now() >= Date.parse(plan.startsAt) - 15 * 60_000 && Date.now() < Date.parse(plan.endsAt)
        return <div className="planned-session" key={plan.id}>
          <span><strong>{new Date(plan.startsAt).toLocaleDateString('en-US', { timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric' })}</strong> · {localEnd(plan.startsAt)}–{localEnd(plan.endsAt)}</span>
          <div className="planned-session__actions">
            {arrivalOpen && <button disabled={busy || !currentWindow?.maxMinutes || Boolean(state.mine && !own)} onClick={async () => {
              if (!token || !currentWindow?.maxMinutes) return
              setBusy(true); setError('')
              try {
                const remaining = Math.max(1, Math.ceil((Date.parse(plan.endsAt) - Date.now()) / 60_000))
                await state.save(roomId, Math.min(remaining, currentWindow.maxMinutes))
                await planRequest(`/mine/${plan.id}`, token, { method: 'DELETE' })
                await loadPlans()
              } catch (e) { setError(e instanceof Error ? e.message : 'Could not check in.') }
              finally { setBusy(false) }
            }}>I’m here — check in</button>}
            <button disabled={busy} onClick={async () => { if (!token) return; setBusy(true); setError(''); try { await planRequest(`/mine/${plan.id}`, token, { method: 'DELETE' }); await loadPlans() } catch (e) { setError(e instanceof Error ? e.message : 'Could not cancel the plan.') } finally { setBusy(false) } }}>Cancel plan</button>
          </div>
        </div>
      })}
    </div>}
    <dialog ref={dialog} className="checkin-dialog" aria-labelledby="checkin-title">
      <form onSubmit={async event => {
        event.preventDefault(); setBusy(true); setError('')
        try {
          if (workflowStep === 'now') await state.save(roomId, minutes)
          else if (workflowStep === 'later' && token) {
            await planRequest('/mine', token, { method: 'POST', body: JSON.stringify({ roomId, date: selectedDate, time: selectedTime, durationMinutes: minutes }) })
            await loadPlans()
          }
          dialog.current?.close()
        } catch (e) { setError(e instanceof Error ? e.message : 'Your time could not be saved.') }
        finally { setBusy(false) }
      }}>
        <p className="section-label">ROOM CHECK-IN</p>
        {workflowStep === 'choice' && <>
          <h2 id="checkin-title">When are you checking in?</h2>
          <p>Choose whether you are in the room now or planning to use it later.</p>
          <div className="checkin-choice">
            <button type="button" disabled={!currentWindow?.maxMinutes || Boolean(state.mine && !own)} onClick={() => { setWorkflowStep('now'); setSelectedTime('now'); setMinutes(Math.min(30, currentWindow?.maxMinutes || 30)); setError('') }}><strong>Check in now</strong><span>Add yourself to the live student count.</span></button>
            <button type="button" onClick={chooseLater}><strong>Choose a later time</strong><span>Pick a day and time during the next seven days.</span></button>
          </div>
          {!currentWindow?.maxMinutes && currentWindow && <p role="alert">You cannot check in now because a class is in progress or begins too soon. You can check a later time instead.</p>}
          {state.mine && !own && <p role="alert">You are already checked into another room. You can still choose a later time.</p>}
          <div className="checkin-actions checkin-actions--final"><button type="button" onClick={() => dialog.current?.close()}>Cancel</button></div>
        </>}
        {workflowStep === 'now' && <>
          <button className="checkin-back" type="button" onClick={() => { setWorkflowStep('choice'); setError('') }}>← Back</button>
          <h2 id="checkin-title">Check in now</h2>
          <p>Your check-in starts immediately and adds you to the live student count.</p>
          <div className="session-choice" aria-live="polite"><strong>Starting now</strong>{selectedWindow?.nextClass && <span>Next class: {selectedWindow.nextClass.startTime}</span>}</div>
          <div className="checkin-actions">{[30, 60, 90].map(value => <button type="button" className={minutes === value ? 'is-selected' : ''} key={value} disabled={value > (selectedWindow?.maxMinutes || 0)} onClick={() => setMinutes(value)}>{value} min</button>)}</div>
          <label>Custom duration in minutes<input type="number" min="1" max={selectedWindow?.maxMinutes || 180} required value={minutes} onChange={e => setMinutes(Number(e.target.value))} /></label>
          <p>{selectedWindow ? `You can stay checked in for up to ${selectedWindow.maxMinutes} minutes before the next class or midnight.` : 'Checking the room schedule…'}</p>
          {selectedWindow && !selectedWindow.maxMinutes && <p role="alert">A scheduled class prevents check-in at this time.</p>}
          {error && <p role="alert">{error}</p>}
          <div className="checkin-actions checkin-actions--final"><button type="button" disabled={busy} onClick={() => dialog.current?.close()}>Cancel</button><button disabled={busy || !selectedWindow?.maxMinutes || Boolean(state.mine && !own)}>{busy ? 'Saving…' : own ? 'Update live check-in' : 'Check in now'}</button></div>
        </>}
        {workflowStep === 'later' && <>
          <button className="checkin-back" type="button" onClick={() => { setWorkflowStep('choice'); setError('') }}>← Back</button>
          <h2 id="checkin-title">Choose a later time</h2>
          <p>Choose when you plan to arrive. This does not reserve the room or add you to the live count until you arrive.</p>
          <fieldset className="session-days"><legend>Choose a day</legend>{days.map((item, index) => <button type="button" disabled={index === 0 && !firstTodayFutureTime} className={selectedDate === item.date ? 'is-selected' : ''} aria-pressed={selectedDate === item.date} key={item.date} onClick={() => { setSelectedDate(item.date); setSelectedTime(index === 0 ? firstTodayFutureTime! : '07:00'); setError('') }}><strong>{index === 0 ? 'Today' : item.day}</strong><span>{item.label}</span></button>)}</fieldset>
          <fieldset className="session-times"><legend>Choose a start time</legend>
            {timeSlots.map(value => {
              const slotMinutes = Number(value.slice(0, 2)) * 60 + Number(value.slice(3))
              const disabled = selectedDate === days[0].date && slotMinutes <= newYorkNow().minutes + 5
              return <button type="button" key={value} disabled={disabled} className={selectedTime === value ? 'is-selected' : ''} aria-pressed={selectedTime === value} onClick={() => { setSelectedTime(value); setError('') }}>{displaySlot(value)}</button>
            })}
          </fieldset>
          <div className="session-choice" aria-live="polite">
            <strong>{`${selectedDay?.day}, ${selectedDay?.label} at ${displaySlot(selectedTime)}`}</strong>
            <span>{plannedCount === 1 ? '1 student is planning to be here' : `${plannedCount} students are planning to be here`}</span>
            {selectedWindow?.nextClass && <span>Next class: {selectedWindow.nextClass.startTime}</span>}
          </div>
          <div className="checkin-actions">{[30, 60, 90].map(value => <button type="button" className={minutes === value ? 'is-selected' : ''} key={value} disabled={value > (selectedWindow?.maxMinutes || 0)} onClick={() => setMinutes(value)}>{value} min</button>)}</div>
          <label>Planned duration in minutes<input type="number" min="15" max={selectedWindow?.maxMinutes || 180} required value={minutes} onChange={e => setMinutes(Number(e.target.value))} /></label>
          <p>{selectedWindow ? `This time is available for up to ${selectedWindow.maxMinutes} minutes before the next class or 11:00 PM.` : 'Checking the class schedule…'}</p>
          {selectedWindow && !selectedWindow.maxMinutes && <p role="alert">You cannot plan a check-in at this time because a class is scheduled in the room.</p>}
          {error && <p role="alert">{error}</p>}
          <div className="checkin-actions checkin-actions--final"><button type="button" disabled={busy} onClick={() => dialog.current?.close()}>Cancel</button><button disabled={busy || !selectedWindow?.maxMinutes}>{busy ? 'Saving…' : 'Save later check-in'}</button></div>
        </>}
      </form>
    </dialog>
  </section>
}
export function ActiveCheckin() {
  const state = useCheckins()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [now, setNow] = useState(Date.now)
  const [expanded, setExpanded] = useState(false)
  const [extra, setExtra] = useState(15)
  const [roomName, setRoomName] = useState('')
  const roomId = state?.mine?.roomId
  const endsAt = state?.mine?.endsAt
  useEffect(() => {
    setNow(Date.now())
    if (!endsAt) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [endsAt])
  useEffect(() => {
    setExpanded(false); setError(''); setRoomName('')
    if (!roomId) return
    let live = true
    fetch(`/api/rooms/${encodeURIComponent(roomId)}`).then(async response => {
      if (!response.ok) return
      const room = await response.json()
      if (live && typeof room?.room === 'string') setRoomName(room.room)
    }).catch(() => {})
    return () => { live = false }
  }, [roomId])
  const seconds = endsAt ? Math.max(0, Math.ceil((Date.parse(endsAt) - now) / 1000)) : 0
  const visible = Boolean(state?.mine && seconds > 0)
  useEffect(() => {
    if (endsAt && !seconds) void state?.refresh()
  }, [endsAt, seconds === 0])
  if (!visible || !state?.mine) return null
  const label = roomName || state.mine.roomId.replace(/-/g, ' ')
  return <aside className="active-checkin" aria-label="Current room check-in">
    <div className="active-checkin__row">
      <button className="active-checkin__summary" aria-expanded={expanded} aria-controls="checkin-quick-controls" onClick={() => setExpanded(!expanded)}>
        <span><strong>Currently checked in</strong><span className="active-checkin__room">{label}</span></span>
        <span className="active-checkin__clock" role="timer" aria-label="Time remaining">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}<small>remaining</small></span>
      </button>
      <div className="active-checkin__actions">
        <button disabled={busy} onClick={() => setExpanded(!expanded)} aria-expanded={expanded} aria-controls="checkin-quick-controls">Add time</button>
        <button disabled={busy} onClick={async () => { setBusy(true); setError(''); try { await state.leave() } catch { setError('Could not check out. Please retry.') } finally { setBusy(false) } }}>{busy ? 'Please wait…' : 'Check out'}</button>
      </div>
    </div>
    {expanded && <form id="checkin-quick-controls" className="active-checkin__controls" onSubmit={async event => {
      event.preventDefault(); setBusy(true); setError('')
      try {
        const remaining = Math.ceil((Date.parse(state.mine!.endsAt) - Date.now()) / 60000)
        if (remaining <= 0) throw new Error('Your check-in has expired. Check in again from the room page.')
        await state.save(state.mine!.roomId, remaining + extra)
        setExpanded(false)
      } catch (e) { setError(e instanceof Error ? e.message : 'Could not add time.') }
      finally { setBusy(false) }
    }}>
      <label>Add minutes <input type="number" min="1" max="180" step="1" required value={extra} onChange={event => setExtra(Number(event.target.value))} /></label>
      <button disabled={busy}>Confirm added time</button>
      <Link to={`/spaces/rooms/${state.mine.roomId}`}>Room details</Link>
      <p>Rounded up to the next full minute. Extensions must end before the next class and stay within the room’s time limit.</p>
    </form>}
    {error && <p role="alert">{error}</p>}
  </aside>
}
