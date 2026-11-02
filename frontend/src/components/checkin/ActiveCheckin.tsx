import { useEffect, useState, type FormEvent } from 'react'
import { useCheckins } from '../../state/checkins'
import ExtendForm from './ExtendForm'
import { useRoomName } from './useRoomName'
import { useRoomWindowWhen } from './useRoomWindowWhen'
import { useSecondsLeft } from './useSecondsLeft'

const DEFAULT_EXTRA_MINUTES = 15

function formatCountdown(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

export default function ActiveCheckin() {
  const state = useCheckins()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [extra, setExtra] = useState(DEFAULT_EXTRA_MINUTES)
  const roomId = state?.mine?.roomId
  const endsAt = state?.mine?.endsAt
  const refresh = state?.refresh
  const seconds = useSecondsLeft(endsAt)
  const roomName = useRoomName(roomId)
  const roomWindow = useRoomWindowWhen(roomId, expanded)
  const expired = seconds === 0

  // Start collapsed and clear any error when the check-in moves to another room.
  useEffect(() => () => {
    setExpanded(false)
    setError('')
  }, [roomId])

  useEffect(() => {
    if (endsAt && expired) void refresh?.()
  }, [endsAt, expired, refresh])

  if (!state?.mine || expired) return null

  const { mine, save, leave } = state
  const minutesLeft = Math.ceil(seconds / 60)
  const addableMinutes = roomWindow ? Math.max(0, roomWindow.maxMinutes - minutesLeft) : null
  const label = roomName || mine.roomId.replace(/-/g, ' ')

  async function run(action: () => Promise<void>, fallbackMessage: string) {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : fallbackMessage)
    } finally {
      setBusy(false)
    }
  }

  async function addTime() {
    const remaining = Math.ceil((Date.parse(mine.endsAt) - Date.now()) / 60000)
    if (remaining <= 0) {
      throw new Error('Your check-in has expired. Check in again from the room page.')
    }
    await save(mine.roomId, remaining + extra)
    setExpanded(false)
  }

  function handleExtend(event: FormEvent) {
    event.preventDefault()
    void run(addTime, 'Could not add time.')
  }

  function handleCheckOut() {
    void run(leave, 'Could not check out. Please retry.')
  }

  function toggleExpanded() {
    setExpanded(!expanded)
  }

  return <aside className="active-checkin" aria-label="Current room check-in">
    <div className="active-checkin__row">
      <button
        className="active-checkin__summary"
        aria-expanded={expanded}
        aria-controls="checkin-quick-controls"
        onClick={toggleExpanded}
      >
        <span>
          <strong>Currently checked in</strong>
          <span className="active-checkin__room">{label}</span>
        </span>
        <span className="active-checkin__clock" role="timer" aria-label="Time remaining">
          {formatCountdown(seconds)}<small>remaining</small>
        </span>
      </button>
      <div className="active-checkin__actions">
        <button
          disabled={busy}
          onClick={toggleExpanded}
          aria-expanded={expanded}
          aria-controls="checkin-quick-controls"
        >Add time</button>
        <button disabled={busy} onClick={handleCheckOut}>
          {busy ? 'Please wait…' : 'Check out'}
        </button>
      </div>
    </div>
    {expanded && <ExtendForm
      roomId={mine.roomId}
      extra={extra}
      addableMinutes={addableMinutes}
      busy={busy}
      onExtraChange={setExtra}
      onSubmit={handleExtend}
    />}
    {error && <p role="alert">{error}</p>}
  </aside>
}
