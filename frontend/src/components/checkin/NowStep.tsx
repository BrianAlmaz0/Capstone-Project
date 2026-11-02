import type { SessionWindow } from '../../api/checkins'
import DurationPicker from './DurationPicker'

type NowStepProps = {
  selectedWindow: SessionWindow | null
  minutes: number
  busy: boolean
  error: string
  own: boolean
  hasOtherCheckin: boolean
  onMinutesChange: (minutes: number) => void
  onBack: () => void
  onCancel: () => void
}

export default function NowStep({
  selectedWindow,
  minutes,
  busy,
  error,
  own,
  hasOtherCheckin,
  onMinutesChange,
  onBack,
  onCancel,
}: NowStepProps) {
  const maxMinutes = selectedWindow?.maxMinutes || 0
  const submitLabel = own ? 'Update live check-in' : 'Check in now'

  return <>
    <button className="checkin-back" type="button" onClick={onBack}>← Back</button>
    <h2 id="checkin-title">Check in now</h2>
    <p>Your check-in starts immediately and adds you to the live student count.</p>
    <div className="session-choice" aria-live="polite">
      <strong>Starting now</strong>
      {selectedWindow?.nextClass && <span>Next class: {selectedWindow.nextClass.startTime}</span>}
    </div>
    <DurationPicker
      minutes={minutes}
      maxMinutes={maxMinutes}
      minAllowed={1}
      inputLabel="Custom duration in minutes"
      onChange={onMinutesChange}
    />
    <p>{selectedWindow
      ? `You can stay checked in for up to ${selectedWindow.maxMinutes} minutes `
        + 'before the next class or 11:00 PM.'
      : 'Checking the room schedule…'}</p>
    {selectedWindow && !selectedWindow.maxMinutes && (
      <p role="alert">A scheduled class prevents check-in at this time.</p>
    )}
    {error && <p role="alert">{error}</p>}
    <div className="checkin-actions checkin-actions--final">
      <button type="button" disabled={busy} onClick={onCancel}>Cancel</button>
      <button disabled={busy || !maxMinutes || hasOtherCheckin}>
        {busy ? 'Saving…' : submitLabel}
      </button>
    </div>
  </>
}
