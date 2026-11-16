import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import type { SessionWindow } from '../../api/checkins'
import type { PlanDayTimeline } from '../../api/plans'
import { minutesFromTime } from '../../utils/newYorkTime'
import { displaySlot, type PlanDay } from '../../utils/sessionTime'
import {
  clampNewRange,
  classRanges,
  clockLabel,
  freeRanges,
  rangeContaining,
  timeValue,
  type MinuteRange,
} from './timeRange'

type LaterTimePickerProps = {
  days: PlanDay[]
  selectedDate: string
  selectedStart: string | null
  selectedEnd: string | null
  timeline: PlanDayTimeline | null
  timelineLoading: boolean
  minimumStartMinutes: number
  selectedWindow: SessionWindow | null
  plannedCount: number
  onSelectDay: (index: number) => void
  onSelectRange: (start: string, end: string) => void
}

type DragState = {
  kind: 'new' | 'start' | 'end'
  anchor: number
  segment: MinuteRange
}

function plannedCountText(count: number): string {
  return count === 1
    ? '1 student is planning to be here'
    : `${count} students are planning to be here`
}

function position(value: number, open: number, close: number): string {
  return `${((value - open) / (close - open)) * 100}%`
}

export default function LaterTimePicker({
  days,
  selectedDate,
  selectedStart,
  selectedEnd,
  timeline,
  timelineLoading,
  minimumStartMinutes,
  selectedWindow,
  plannedCount,
  onSelectDay,
  onSelectRange,
}: LaterTimePickerProps) {
  const trackRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<DragState | null>(null)
  const [draft, setDraft] = useState<MinuteRange | null>(null)
  const selectedDay = days.find((item) => item.date === selectedDate)
  const open = timeline ? minutesFromTime(timeline.openTime) : 7 * 60
  const close = timeline ? minutesFromTime(timeline.closeTime) : 23 * 60
  const maxDuration = timeline?.maxDurationMinutes ?? 180
  const blocks = useMemo(
    () => classRanges(timeline?.classes ?? [], open, close),
    [timeline, open, close],
  )
  const available = useMemo(
    () => freeRanges(open, close, blocks, minimumStartMinutes),
    [open, close, blocks, minimumStartMinutes],
  )

  useEffect(() => {
    setDraft(selectedStart && selectedEnd
      ? { start: minutesFromTime(selectedStart), end: minutesFromTime(selectedEnd) }
      : null)
  }, [selectedDate, selectedStart, selectedEnd])

  function minuteAt(clientX: number): number {
    const bounds = trackRef.current?.getBoundingClientRect()
    if (!bounds?.width) return open
    const ratio = Math.max(0, Math.min(1, (clientX - bounds.left) / bounds.width))
    return Math.round(open + ratio * (close - open))
  }

  function commit(range: MinuteRange | null) {
    if (range && range.end > range.start) onSelectRange(timeValue(range.start), timeValue(range.end))
  }

  function startNewRange(event: PointerEvent<HTMLDivElement>) {
    if (!timeline || event.button !== 0) return
    const anchor = minuteAt(event.clientX)
    const segment = rangeContaining(available, anchor)
    if (!segment) return
    event.currentTarget.setPointerCapture(event.pointerId)
    dragRef.current = { kind: 'new', anchor, segment }
    setDraft({ start: anchor, end: anchor })
  }

  function moveNewRange(event: PointerEvent<HTMLDivElement>) {
    const dragging = dragRef.current
    if (dragging?.kind !== 'new') return
    setDraft(clampNewRange(dragging.anchor, minuteAt(event.clientX), dragging.segment, maxDuration))
  }

  function finishNewRange(event: PointerEvent<HTMLDivElement>) {
    if (dragRef.current?.kind !== 'new') return
    event.currentTarget.releasePointerCapture(event.pointerId)
    dragRef.current = null
    setDraft((current) => {
      commit(current)
      return current?.end === current?.start ? null : current
    })
  }

  function startRangeWithKeyboard(event: KeyboardEvent<HTMLDivElement>) {
    if (draft || (event.key !== 'Enter' && event.key !== ' ')) return
    const segment = available[0]
    if (!segment || segment.end <= segment.start) return
    event.preventDefault()
    const range = {
      start: segment.start,
      end: Math.min(segment.end, segment.start + 30, segment.start + maxDuration),
    }
    setDraft(range)
    commit(range)
  }

  function startHandleDrag(event: PointerEvent<HTMLSpanElement>, kind: 'start' | 'end') {
    if (!draft || event.button !== 0) return
    event.stopPropagation()
    const reference = kind === 'start' ? draft.start : Math.max(draft.start, draft.end - 1)
    const segment = rangeContaining(available, reference)
    if (!segment) return
    event.currentTarget.setPointerCapture(event.pointerId)
    dragRef.current = { kind, anchor: reference, segment }
  }

  function moveHandle(event: PointerEvent<HTMLSpanElement>) {
    const dragging = dragRef.current
    if (!dragging || dragging.kind === 'new' || !draft) return
    const point = minuteAt(event.clientX)
    if (dragging.kind === 'start') {
      const start = Math.max(
        dragging.segment.start,
        draft.end - maxDuration,
        Math.min(point, draft.end - 1),
      )
      setDraft({ ...draft, start })
    } else {
      const end = Math.min(
        dragging.segment.end,
        draft.start + maxDuration,
        Math.max(point, draft.start + 1),
      )
      setDraft({ ...draft, end })
    }
  }

  function finishHandle(event: PointerEvent<HTMLSpanElement>) {
    if (!dragRef.current || dragRef.current.kind === 'new') return
    event.currentTarget.releasePointerCapture(event.pointerId)
    dragRef.current = null
    commit(draft)
  }

  function moveHandleWithKeyboard(event: KeyboardEvent<HTMLSpanElement>, kind: 'start' | 'end') {
    if (!draft || !['ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp'].includes(event.key)) return
    event.preventDefault()
    const change = event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? -1 : 1
    const reference = kind === 'start' ? draft.start : Math.max(draft.start, draft.end - 1)
    const segment = rangeContaining(available, reference)
    if (!segment) return
    const next = kind === 'start'
      ? {
          ...draft,
          start: Math.max(segment.start, draft.end - maxDuration, Math.min(draft.end - 1, draft.start + change)),
        }
      : {
          ...draft,
          end: Math.min(segment.end, draft.start + maxDuration, Math.max(draft.start + 1, draft.end + change)),
        }
    setDraft(next)
  }

  const duration = draft ? draft.end - draft.start : 0
  const summary = draft && duration > 0 && selectedDay
    ? `${selectedDay.day}, ${selectedDay.label} · ${clockLabel(draft.start)}–${clockLabel(draft.end)} · ${duration} min`
    : null
  const windowMatchesDraft = Boolean(
    draft && selectedStart && minutesFromTime(selectedStart) === draft.start,
  )
  const tickValues = [7, 11, 15, 19, 23].map((hour) => hour * 60)

  return <>
    <fieldset className="session-days">
      <legend>Choose a day</legend>
      <div className="session-days__tabs">
        {days.map((item, index) => <button
          type="button"
          className={selectedDate === item.date ? 'is-selected' : ''}
          aria-pressed={selectedDate === item.date}
          key={item.date}
          onClick={() => onSelectDay(index)}
        >
          <strong>{index === 0 ? 'Today' : item.day}</strong>
          <span>{item.label}</span>
        </button>)}
      </div>
    </fieldset>

    <fieldset className="session-time-range">
      <legend>Choose your time</legend>
      <p className="session-time-range__help" id="time-range-help">
        Press on a free time, then drag to when you plan to leave.
      </p>
      {timelineLoading && <p className="session-time-range__status">Loading this room’s classes…</p>}
      {!timelineLoading && timeline && <div className="time-range">
        <div className="time-range__ticks" aria-hidden="true">
          {tickValues.map((value) => <span
            key={value}
            style={{ left: position(value, open, close) }}
          >{clockLabel(value)}</span>)}
        </div>
        <div
          ref={trackRef}
          className="time-range__track"
          role="group"
          tabIndex={0}
          aria-label="Daily time range. Press Enter to choose the first free range."
          aria-describedby="time-range-help"
          onKeyDown={startRangeWithKeyboard}
          onPointerDown={startNewRange}
          onPointerMove={moveNewRange}
          onPointerUp={finishNewRange}
          onPointerCancel={finishNewRange}
        >
          {minimumStartMinutes > open && <span
            className="time-range__blocked time-range__blocked--past"
            style={{ left: '0', width: position(Math.min(minimumStartMinutes, close), open, close) }}
            aria-label={`Unavailable before ${clockLabel(Math.min(minimumStartMinutes, close))}`}
          />}
          {blocks.map((block) => <span
            className="time-range__blocked time-range__blocked--class"
            key={`${block.start}-${block.end}`}
            style={{
              left: position(block.start, open, close),
              width: position(block.end - block.start + open, open, close),
            }}
            tabIndex={0}
            title={`Class ${clockLabel(block.start)} to ${clockLabel(block.end)}`}
            aria-label={`Class, ${clockLabel(block.start)} to ${clockLabel(block.end)}. Unavailable.`}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => event.currentTarget.focus()}
          >
            <span className="time-range__class-label">Class</span>
            <span className="time-range__tooltip">{clockLabel(block.start)}–{clockLabel(block.end)}</span>
          </span>)}
          {draft && duration > 0 && <span
            className="time-range__selection"
            style={{
              left: position(draft.start, open, close),
              width: position(duration + open, open, close),
            }}
          />}
          {draft && <>
            <span
              className="time-range__handle time-range__handle--start"
              role="slider"
              tabIndex={0}
              aria-label="Session start time"
              aria-valuemin={open}
              aria-valuemax={Math.max(open, draft.end - 1)}
              aria-valuenow={draft.start}
              aria-valuetext={clockLabel(draft.start)}
              style={{ left: position(draft.start, open, close) }}
              onPointerDown={(event) => startHandleDrag(event, 'start')}
              onPointerMove={moveHandle}
              onPointerUp={finishHandle}
              onPointerCancel={finishHandle}
              onKeyDown={(event) => moveHandleWithKeyboard(event, 'start')}
              onKeyUp={() => commit(draft)}
            ><span>{clockLabel(draft.start)}</span></span>
            <span
              className="time-range__handle time-range__handle--end"
              role="slider"
              tabIndex={0}
              aria-label="Session end time"
              aria-valuemin={Math.min(close, draft.start + 1)}
              aria-valuemax={close}
              aria-valuenow={draft.end}
              aria-valuetext={clockLabel(draft.end)}
              style={{ left: position(draft.end, open, close) }}
              onPointerDown={(event) => startHandleDrag(event, 'end')}
              onPointerMove={moveHandle}
              onPointerUp={finishHandle}
              onPointerCancel={finishHandle}
              onKeyDown={(event) => moveHandleWithKeyboard(event, 'end')}
              onKeyUp={() => commit(draft)}
            ><span>{clockLabel(draft.end)}</span></span>
          </>}
        </div>
        <div className="time-range__legend">
          <span><i className="is-free" />Free</span>
          <span><i className="is-class" />Class</span>
          {minimumStartMinutes > open && <span><i className="is-past" />Unavailable</span>}
        </div>
      </div>}
    </fieldset>

    {summary && <div className="session-choice" aria-live="polite">
      <strong>{summary}</strong>
      {windowMatchesDraft && selectedWindow && <span>{plannedCountText(plannedCount)}</span>}
      {windowMatchesDraft && selectedWindow?.nextClass && <span>
        Next class: {displaySlot(selectedWindow.nextClass.startTime)}
      </span>}
    </div>}
  </>
}
