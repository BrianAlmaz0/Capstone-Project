import { describe, expect, it } from 'vitest'
import {
  CLOSE_MINUTES,
  minutesFromTime,
  newYorkParts,
  OPEN_MINUTES,
  TIME_ZONE,
} from '../../utils/newYorkTime'

describe('newYorkTime constants', () => {
  it('opens at 7:00 and closes at 23:00 New York time', () => {
    expect(TIME_ZONE).toBe('America/New_York')
    expect(OPEN_MINUTES).toBe(420)
    expect(CLOSE_MINUTES).toBe(1380)
  })
})

describe('newYorkParts', () => {
  it('uses daylight time (UTC-4) in summer', () => {
    const parts = newYorkParts(new Date('2026-07-01T16:30:00Z'))
    expect(parts).toMatchObject({
      year: '2026',
      month: '07',
      day: '01',
      weekday: 'Wednesday',
      hour: '12',
      minute: '30',
    })
  })

  it('uses standard time (UTC-5) in winter', () => {
    const parts = newYorkParts(new Date('2026-01-15T16:30:00Z'))
    expect(parts).toMatchObject({ month: '01', day: '15', hour: '11', minute: '30' })
  })

  it('shifts by an hour across the spring-forward change', () => {
    const before = newYorkParts(new Date('2026-03-08T06:59:00Z'))
    const after = newYorkParts(new Date('2026-03-08T07:00:00Z'))
    expect(before).toMatchObject({ hour: '01', minute: '59' })
    expect(after).toMatchObject({ hour: '03', minute: '00' })
  })

  it('shifts by an hour across the fall-back change', () => {
    const before = newYorkParts(new Date('2026-11-01T05:59:00Z'))
    const after = newYorkParts(new Date('2026-11-01T06:00:00Z'))
    expect(before).toMatchObject({ hour: '01', minute: '59' })
    expect(after).toMatchObject({ hour: '01', minute: '00' })
  })

  it('reports midnight as hour 00, not 24', () => {
    const parts = newYorkParts(new Date('2026-01-15T05:00:00Z'))
    expect(parts.hour).toBe('00')
  })
})

describe('minutesFromTime', () => {
  it('converts HH:MM to minutes after midnight', () => {
    expect(minutesFromTime('00:00')).toBe(0)
    expect(minutesFromTime('07:00')).toBe(OPEN_MINUTES)
    expect(minutesFromTime('22:59')).toBe(CLOSE_MINUTES - 1)
  })
})
