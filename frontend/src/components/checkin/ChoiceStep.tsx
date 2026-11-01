import type { SessionWindow } from '../../api/checkins'

type ChoiceStepProps = {
  currentWindow: SessionWindow | null
  isClosed: boolean
  hasOtherCheckin: boolean
  onChooseNow: () => void
  onChooseLater: () => void
  onCancel: () => void
}

export default function ChoiceStep({
  currentWindow,
  isClosed,
  hasOtherCheckin,
  onChooseNow,
  onChooseLater,
  onCancel,
}: ChoiceStepProps) {
  const cannotCheckInNow = isClosed || !currentWindow?.maxMinutes || hasOtherCheckin
  const blockedByClass = !isClosed && currentWindow && !currentWindow.maxMinutes

  return <>
    <h2 id="checkin-title">When are you checking in?</h2>
    <p>Choose whether you are in the room now or planning to use it later.</p>
    <div className="checkin-choice">
      <button type="button" disabled={cannotCheckInNow} onClick={onChooseNow}>
        <strong>Check in now</strong>
        <span>Add yourself to the live student count.</span>
      </button>
      <button type="button" onClick={onChooseLater}>
        <strong>Choose a later time</strong>
        <span>Pick a day and time during the next seven days.</span>
      </button>
    </div>
    {isClosed && <p role="alert">Check-ins are available from 7:00 AM to 11:00 PM.</p>}
    {blockedByClass && <p role="alert">
      You cannot check in now because a class is in progress or begins too soon.
      You can check a later time instead.
    </p>}
    {hasOtherCheckin && <p role="alert">
      You are already checked into another room. You can still choose a later time.
    </p>}
    <div className="checkin-actions checkin-actions--final">
      <button type="button" onClick={onCancel}>Cancel</button>
    </div>
  </>
}
