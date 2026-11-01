import { describe, expect, it } from 'vitest'
import { MOCK_ROOM_RESULTS } from '../../data/mockRooms'
import { classifyRoomQuery, defaultSearchMoment, listedFloors, validateSearch } from '../../utils/search'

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

describe('search results', () => {
  it('lists only the floors recorded for the selected building', () => {
    expect(listedFloors(MOCK_ROOM_RESULTS, 'North Building')).toEqual(['2'])
    expect(listedFloors(MOCK_ROOM_RESULTS, 'West Building')).toEqual(['3'])
    expect(listedFloors(MOCK_ROOM_RESULTS, 'Thomas Hunter Hall')).toEqual([])
  })

  it('reports a building with no sample rooms separately from a floor with no match', () => {
    expect(
      classifyRoomQuery(MOCK_ROOM_RESULTS, {
        building: 'Thomas Hunter Hall',
        floor: '',
      }).status,
    ).toBe('source-empty')

    const northFloorTwo = classifyRoomQuery(MOCK_ROOM_RESULTS, {
      building: 'North Building',
      floor: '2',
    })
    expect(northFloorTwo.status).toBe('ready')
    expect(northFloorTwo.rooms.map((room) => room.roomName)).toEqual(['N-201'])

    expect(
      classifyRoomQuery(MOCK_ROOM_RESULTS, { building: 'North Building', floor: '9' }).status,
    ).toBe('no-match')
  })
})
