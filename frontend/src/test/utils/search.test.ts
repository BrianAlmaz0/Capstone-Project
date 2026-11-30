import { describe, expect, it } from 'vitest'
import {
  defaultSearchMoment,
  outOfTermNotice,
  validateSearch,
} from '../../utils/search'

const allowed = {
  buildings: ['North Building', 'West Building', 'Thomas Hunter Hall'],
  days: ['monday', 'wednesday'],
  floors: ['2'],
}

describe('search validation', () => {
  it('requires a building, day, and time', () => {
    expect(
      validateSearch({ building: '', day: '', time: '', floor: '' }, { ...allowed, floors: [] }),
    ).toEqual({
      building: 'Please select a building.',
      day: 'Please select a day.',
      time: 'Please choose a time.',
    })
  })

  it('rejects a building, day, time, or floor that is not in the allowed lists', () => {
    expect(
      validateSearch(
        { building: 'Library', day: 'friday', time: '99:99', floor: '9' },
        allowed,
      ),
    ).toEqual({
      building: 'Select a building from the list.',
      day: 'Select a day from the list.',
      time: 'Enter a valid time.',
      floor: 'Select a floor listed for this building.',
    })
  })

  it('allows an empty floor and a listed floor', () => {
    expect(
      validateSearch(
        { building: 'North Building', day: 'monday', time: '14:00', floor: '' },
        allowed,
      ),
    ).toEqual({})
    expect(
      validateSearch(
        { building: 'North Building', day: 'monday', time: '14:00:00', floor: '2' },
        allowed,
      ),
    ).toEqual({})
  })

  it('only allows searches from 7:00 AM until 11:00 PM', () => {
    const base = { building: 'North Building', day: 'monday', floor: '' }
    expect(validateSearch({ ...base, time: '06:59' }, allowed).time).toMatch(/7:00 AM/)
    expect(validateSearch({ ...base, time: '07:00' }, allowed)).toEqual({})
    expect(validateSearch({ ...base, time: '22:59' }, allowed)).toEqual({})
    expect(validateSearch({ ...base, time: '23:00' }, allowed).time).toMatch(/10:59 PM/)
  })
})

describe('default search moment', () => {
  it('uses 7:00 AM today before opening', () => {
    expect(defaultSearchMoment(new Date('2026-11-02T10:30:00Z'))).toMatchObject({ day: 'monday', time: '07:00', adjustment: 'before-open' })
  })

  it('uses the current New York time during search hours', () => {
    expect(defaultSearchMoment(new Date('2026-11-02T19:27:00Z'))).toMatchObject({ day: 'monday', time: '14:27', adjustment: null })
  })

  it('moves to the following day at 7:00 AM after closing', () => {
    expect(defaultSearchMoment(new Date('2026-11-03T04:15:00Z'))).toMatchObject({ day: 'tuesday', dayLabel: 'Tuesday', time: '07:00', adjustment: 'after-close' })
  })
})


describe('outOfTermNotice', () => {
  const fall = { term: '2026 Fall Term', coverageStartDate: '2026-08-28', coverageEndDate: '2026-12-21' }

  it('is quiet during the term, including its first and last day in New York', () => {
    expect(outOfTermNotice(fall, new Date('2026-11-11T15:00:00Z'))).toBeNull()
    expect(outOfTermNotice(fall, new Date('2026-08-28T12:00:00Z'))).toBeNull()
    // 11:30 PM on Dec 21 in New York is already Dec 22 in UTC
    expect(outOfTermNotice(fall, new Date('2026-12-22T04:30:00Z'))).toBeNull()
  })

  it('warns once the term has ended', () => {
    expect(outOfTermNotice(fall, new Date('2026-12-22T15:00:00Z'))).toContain(
      'ended on December 21, 2026',
    )
  })

  it('warns before the term starts', () => {
    expect(outOfTermNotice(fall, new Date('2026-08-20T15:00:00Z'))).toContain(
      'starts on August 28, 2026',
    )
  })
})
