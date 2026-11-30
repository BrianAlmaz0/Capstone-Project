import { describe, expect, it } from 'vitest'
import { clampNewRange, classRanges, freeRanges, rangeContaining, timeValue } from './timeRange'

describe('check-in time range helpers', () => {
  it('clips and merges overlapping class blocks', () => {
    expect(classRanges([
      { startTime: '06:30', endTime: '08:00' },
      { startTime: '07:45', endTime: '09:00' },
      { startTime: '22:30', endTime: '23:30' },
    ], 420, 1380)).toEqual([
      { start: 420, end: 540 },
      { start: 1350, end: 1380 },
    ])
  })

  it('builds free ranges after the earliest allowed start', () => {
    const ranges = freeRanges(420, 1380, [
      { start: 600, end: 660 },
      { start: 900, end: 960 },
    ], 500)
    expect(ranges).toEqual([
      { start: 500, end: 600 },
      { start: 660, end: 900 },
      { start: 960, end: 1380 },
    ])
    expect(rangeContaining(ranges, 600)).toBeNull()
    expect(rangeContaining(ranges, 660)).toEqual({ start: 660, end: 900 })
  })

  it('supports backward dragging and clamps at class and three-hour boundaries', () => {
    const segment = { start: 660, end: 900 }
    expect(clampNewRange(800, 700, segment, 180)).toEqual({ start: 700, end: 800 })
    expect(clampNewRange(700, 1000, segment, 180)).toEqual({ start: 700, end: 880 })
    expect(clampNewRange(850, 1000, segment, 180)).toEqual({ start: 850, end: 900 })
  })

  it('formats exact whole-minute values', () => {
    expect(timeValue(607)).toBe('10:07')
    expect(timeValue(1380)).toBe('23:00')
  })
})
