import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../state/auth'
import { CheckinCount, checkinRequest, useCheckins } from '../state/checkins'

export function localEnd(value: string) {
  return new Date(value).toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' })
}
export default function RoomCheckin({ roomId }: { roomId: string }) {
  const { user } = useAuth()
  const state = useCheckins()
  const dialog = useRef<HTMLDialogElement>(null)
  const [minutes, setMinutes] = useState(30)
  const [window, setWindow] = useState<{ maxMinutes: number; nextClass: { startTime: string } | null } | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let live = true
    setWindow(null)
    const load = () => checkinRequest(`/window/${encodeURIComponent(roomId)}`).then(data => { if (live) setWindow(data) }).catch(() => { if (live) setWindow(null) })
    void load()
    const timer = setInterval(() => { void load() }, 15000)
    return () => { live = false; clearInterval(timer) }
  }, [roomId])
  if (!state) return null
  const own = state.mine?.roomId === roomId
  return <section className="room-checkin">
    <h2>Who’s studying here?</h2>
    <CheckinCount roomId={roomId} />
    <p>Student reports, not an exact occupancy count. Checking in does not reserve a room or guarantee access.</p>
    <p>Check-ins start now (New York time), regardless of your search day.</p>
    {window?.nextClass && <p>Next class today: {window.nextClass.startTime}</p>}
    {!user ? <Link to="/login">Log in to check in</Link> : state.mine && !own ? <p>Leave your current room before checking in here.</p> : <button disabled={!window?.maxMinutes} onClick={() => { setError(''); setMinutes(Math.min(30, window?.maxMinutes || 30)); dialog.current?.showModal() }}>{own ? 'Change end time' : 'Check in here'}</button>}
    {window && !window.maxMinutes && <p>A class is happening now or begins too soon to check in.</p>}
    {!window && <p>Current schedule could not be loaded. Check-in is temporarily unavailable.</p>}
    {own && <p>You’re checked in until {localEnd(state.mine!.endsAt)}.</p>}
    <dialog ref={dialog} className="checkin-dialog" aria-labelledby="checkin-title">
      <form onSubmit={async event => {
        event.preventDefault(); setBusy(true); setError('')
        try { await state.save(roomId, minutes); dialog.current?.close() }
        catch (e) { setError(e instanceof Error ? e.message : 'Check-in failed.') }
        finally { setBusy(false) }
      }}>
        <h2 id="checkin-title">{own ? 'Change your stay' : 'Check in to this room'}</h2>
        <p>How long from now are you planning to stay?</p>
        <div className="checkin-actions">{[30, 60, 90].map(value => <button type="button" key={value} disabled={value > (window?.maxMinutes || 0)} onClick={() => setMinutes(value)}>{value} min</button>)}</div>
        <label>Minutes (custom duration)<input type="number" min="1" max={window?.maxMinutes || 180} required value={minutes} onChange={e => setMinutes(Number(e.target.value))} /></label>
        {Number.isInteger(minutes) && minutes >= 1 && minutes <= 180 && <p>Ends at {localEnd(new Date(Date.now() + minutes * 60000).toISOString())} New York time.</p>}
        <p>Up to {window?.maxMinutes} minutes, ending before the next class or midnight.</p>
        {error && <p role="alert">{error}</p>}
        <div className="checkin-actions"><button type="button" disabled={busy} onClick={() => dialog.current?.close()}>Cancel</button><button disabled={busy}>{busy ? 'Saving…' : 'Confirm check-in'}</button></div>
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
