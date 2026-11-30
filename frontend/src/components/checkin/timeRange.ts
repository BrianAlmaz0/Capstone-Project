import type { PlanClassBlock } from '../../api/plans'
import { minutesFromTime } from '../../utils/newYorkTime'

export type MinuteRange = { start: number; end: number }

export function timeValue(minutes: number): string {
  const safe = Math.max(0, Math.min(24 * 60, Math.round(minutes)))
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`
}

export function clockLabel(minutes: number): string {
  const value = timeValue(minutes)
  const [hour, minute] = value.split(':').map(Number)
  return new Date(Date.UTC(2020, 0, 1, hour, minute)).toLocaleTimeString('en-US', {
    timeZone: 'UTC',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function classRanges(
  classes: PlanClassBlock[],
  open: number,
  close: number,
): MinuteRange[] {
  return classes
    .map((item) => ({
      start: Math.max(open, minutesFromTime(item.startTime)),
      end: Math.min(close, minutesFromTime(item.endTime)),
    }))
    .filter((item) => item.end > item.start)
    .sort((left, right) => left.start - right.start || left.end - right.end)
    .reduce<MinuteRange[]>((ranges, item) => {
      const previous = ranges.at(-1)
      if (previous && item.start <= previous.end) previous.end = Math.max(previous.end, item.end)
      else ranges.push({ ...item })
      return ranges
    }, [])
}

export function freeRanges(
  open: number,
  close: number,
  classes: MinuteRange[],
  minimumStart: number,
): MinuteRange[] {
  const ranges: MinuteRange[] = []
  let cursor = Math.max(open, minimumStart)
  for (const block of classes) {
    if (block.end <= cursor) continue
    if (block.start > cursor) ranges.push({ start: cursor, end: block.start })
    cursor = Math.max(cursor, block.end)
  }
  if (cursor < close) ranges.push({ start: cursor, end: close })
  return ranges
}

export function rangeContaining(ranges: MinuteRange[], minute: number): MinuteRange | null {
  return ranges.find((range) => minute >= range.start && minute < range.end) ?? null
}

export function clampNewRange(anchor: number, point: number, segment: MinuteRange, max: number) {
  const bounded = Math.max(segment.start, Math.min(segment.end, point))
  const limited = Math.max(anchor - max, Math.min(anchor + max, bounded))
  return { start: Math.min(anchor, limited), end: Math.max(anchor, limited) }
}
