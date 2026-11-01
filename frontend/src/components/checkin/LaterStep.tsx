import type { CheckinWorkflow } from './useCheckinWorkflow'
import DurationPicker from './DurationPicker'
import LaterTimePicker from './LaterTimePicker'
import { MIN_PLAN_MINUTES } from '../../utils/sessionTime'

type LaterStepProps = { workflow: CheckinWorkflow }

export default function LaterStep({ workflow }: LaterStepProps) {
  const { selectedWindow, busy, error } = workflow
  const maxMinutes = selectedWindow?.maxMinutes || 0
  const availability = selectedWindow
    ? `This time is available for up to ${selectedWindow.maxMinutes} minutes `
      + 'before the next class or 11:00 PM.'
    : 'Checking the class schedule…'

  return <>
    <button className="checkin-back" type="button" onClick={workflow.backToChoice}>
      ← Back
    </button>
    <h2 id="checkin-title">Choose a later time</h2>
    <p>
      Choose when you plan to arrive. This does not reserve the room or add you to the live
      count until you arrive.
    </p>
    <LaterTimePicker
      days={workflow.days}
      selectedDate={workflow.selectedDate}
      selectedTime={workflow.selectedTime}
      firstTodayTime={workflow.firstTodayTime}
      selectedWindow={selectedWindow}
      plannedCount={workflow.plannedCount}
      onSelectDay={workflow.selectDay}
      onSelectTime={workflow.selectTime}
    />
    <DurationPicker
      minutes={workflow.minutes}
      maxMinutes={maxMinutes}
      minAllowed={MIN_PLAN_MINUTES}
      inputLabel="Planned duration in minutes"
      onChange={workflow.setMinutes}
    />
    <p>{availability}</p>
    {workflow.windowIsTooShort && <p role="alert">
      Less than 15 minutes are free at this time. Choose another time.
    </p>}
    {selectedWindow && !selectedWindow.maxMinutes && <p role="alert">
      You cannot plan a check-in at this time because a class is scheduled in the room.
    </p>}
    {error && <p role="alert">{error}</p>}
    <div className="checkin-actions checkin-actions--final">
      <button type="button" disabled={busy} onClick={workflow.closeDialog}>Cancel</button>
      <button disabled={busy || !maxMinutes || workflow.windowIsTooShort}>
        {busy ? 'Saving…' : 'Save later check-in'}
      </button>
    </div>
  </>
}
