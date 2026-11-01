import type { SessionWindow } from '../../api/checkins'
import { displaySlot, isSlotTooSoon, timeSlots, type PlanDay } from '../../utils/sessionTime'

type LaterTimePickerProps = {
  days: PlanDay[]
  selectedDate: string
  selectedTime: string
  firstTodayTime: string | undefined
  selectedWindow: SessionWindow | null
  plannedCount: number
  onSelectDay: (index: number) => void
  onSelectTime: (time: string) => void
}

function plannedCountText(count: number): string {
  return count === 1
    ? '1 student is planning to be here'
    : `${count} students are planning to be here`
}

export default function LaterTimePicker({
  days,
  selectedDate,
  selectedTime,
  firstTodayTime,
  selectedWindow,
  plannedCount,
  onSelectDay,
  onSelectTime,
}: LaterTimePickerProps) {
  const selectedDay = days.find((item) => item.date === selectedDate)
  const summary = `${selectedDay?.day}, ${selectedDay?.label} at ${displaySlot(selectedTime)}`

  return <>
    <fieldset className="session-days">
      <legend>Choose a day</legend>
      {days.map((item, index) => <button
        type="button"
        disabled={index === 0 && !firstTodayTime}
        className={selectedDate === item.date ? 'is-selected' : ''}
        aria-pressed={selectedDate === item.date}
        key={item.date}
        onClick={() => onSelectDay(index)}
      >
        <strong>{index === 0 ? 'Today' : item.day}</strong>
        <span>{item.label}</span>
      </button>)}
    </fieldset>
    <fieldset className="session-times">
      <legend>Choose a start time</legend>
      {timeSlots.map((value) => <button
        type="button"
        key={value}
        disabled={selectedDate === days[0].date && isSlotTooSoon(value)}
        className={selectedTime === value ? 'is-selected' : ''}
        aria-pressed={selectedTime === value}
        onClick={() => onSelectTime(value)}
      >{displaySlot(value)}</button>)}
    </fieldset>
    <div className="session-choice" aria-live="polite">
      <strong>{summary}</strong>
      <span>{plannedCountText(plannedCount)}</span>
      {selectedWindow?.nextClass && <span>Next class: {selectedWindow.nextClass.startTime}</span>}
    </div>
  </>
}
