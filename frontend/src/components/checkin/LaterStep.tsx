import type { CheckinWorkflow } from './useCheckinWorkflow'
import LaterTimePicker from './LaterTimePicker'
import { MIN_PLAN_MINUTES, newYorkNow } from '../../utils/sessionTime'
import { OPEN_MINUTES } from '../../utils/newYorkTime'

type LaterStepProps = { workflow: CheckinWorkflow }

export default function LaterStep({ workflow }: LaterStepProps) {
  const { selectedWindow, busy, error } = workflow
  const now = newYorkNow()
  const minimumStartMinutes = workflow.selectedDate === now.date
    ? Math.min(23 * 60, now.minutes + 6)
    : OPEN_MINUTES
  const rangeExceedsWindow = Boolean(
    selectedWindow && workflow.rangeMinutes > selectedWindow.maxMinutes,
  )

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
      selectedStart={workflow.selectedTime === 'now' ? null : workflow.selectedTime}
      selectedEnd={workflow.selectedEndTime}
      timeline={workflow.dayTimeline}
      timelineLoading={workflow.timelineLoading}
      minimumStartMinutes={minimumStartMinutes}
      selectedWindow={selectedWindow}
      plannedCount={workflow.plannedCount}
      onSelectDay={workflow.selectDay}
      onSelectRange={workflow.selectRange}
    />
    {!workflow.selectedTime && !workflow.timelineLoading && <p>
      Select a start and end time on the bar to continue.
    </p>}
    {workflow.selectedWindowLoading && <p>Checking the selected time…</p>}
    {workflow.rangeIsValid && <p>
      Your selected time is available before the next class or 11:00 PM.
    </p>}
    {workflow.windowIsTooShort && <p role="alert">
      Choose a range of at least {MIN_PLAN_MINUTES} minutes.
    </p>}
    {rangeExceedsWindow && <p role="alert">
      This range runs into a class. Choose an earlier end time.
    </p>}
    {selectedWindow && !selectedWindow.maxMinutes && <p role="alert">
      You cannot plan a check-in at this time because a class is scheduled in the room.
    </p>}
    {error && <p role="alert">{error}</p>}
    <div className="checkin-actions checkin-actions--final">
      <button type="button" disabled={busy} onClick={workflow.closeDialog}>Cancel</button>
      <button disabled={busy || !workflow.rangeIsValid}>
        {busy ? 'Saving…' : 'Save later check-in'}
      </button>
    </div>
  </>
}
