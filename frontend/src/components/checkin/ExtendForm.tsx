import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'

const MAX_EXTRA_MINUTES = 180

type ExtendFormProps = {
  roomId: string
  extra: number
  addableMinutes: number | null
  busy: boolean
  onExtraChange: (minutes: number) => void
  onSubmit: (event: FormEvent) => void
}

export default function ExtendForm({
  roomId,
  extra,
  addableMinutes,
  busy,
  onExtraChange,
  onSubmit,
}: ExtendFormProps) {
  const cannotExtend = addableMinutes === 0
  const limitText = cannotExtend
    ? 'This room can’t be extended because of the next class or the 11:00 PM closing time.'
    : `You can add up to ${addableMinutes} more minutes.`

  return <form id="checkin-quick-controls" className="active-checkin__controls" onSubmit={onSubmit}>
    <label>Add minutes <input
      type="number"
      min="1"
      max={addableMinutes ?? MAX_EXTRA_MINUTES}
      step="1"
      required
      value={extra}
      onChange={(event) => onExtraChange(Number(event.target.value))}
    /></label>
    {addableMinutes !== null && <p>{limitText}</p>}
    <button disabled={busy || cannotExtend}>Confirm added time</button>
    <Link to={`/spaces/rooms/${roomId}`}>Room details</Link>
    <p>
      Rounded up to the next full minute. Extensions must end before the next class and stay
      within the room’s time limit.
    </p>
  </form>
}
