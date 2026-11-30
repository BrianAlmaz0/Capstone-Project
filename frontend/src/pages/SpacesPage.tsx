import { useEffect, useState, type FormEvent } from 'react'
import {
  fetchAvailabilityFilters,
  fetchAvailableRooms,
  type AvailabilityFilters,
} from '../api/availability'
import AppLayout from '../components/AppLayout'
import RoomResults from '../components/RoomResults'
import { useStudentWorkflow } from '../state/studentWorkflow'
import type { RoomAvailability } from '../types/availability'
import type { RoomResult } from '../types/room'
import {
  defaultSearchMoment,
  normalizeSearchTime,
  outOfTermNotice,
  validateSearch,
  type RoomQueryStatus,
} from '../utils/search'

const SCHEDULE_HINT_ID = 'spaces-schedule-hint'

function SpacesPage() {
  const {
    search,
    setBuilding,
    setDay,
    setTime,
    setFloor,
    setSubmittedSearch,
    setSearchResults,
    latestRooms,
    availabilityByRoomId: savedAvailabilityByRoomId,
  } = useStudentWorkflow()
  const [errors, setErrors] = useState<ReturnType<typeof validateSearch>>({})
  const [filters, setFilters] = useState<AvailabilityFilters | null>(null)
  const [filterError, setFilterError] = useState('')
  const [rooms, setRooms] = useState<RoomResult[]>([...latestRooms])
  const [availabilityByRoomId, setAvailabilityByRoomId] = useState<
    Record<string, RoomAvailability>
  >({ ...savedAvailabilityByRoomId })
  const [resultStatus, setResultStatus] = useState<RoomQueryStatus | null>(
    search.submitted ? (latestRooms.length > 0 ? 'ready' : 'no-match') : null,
  )
  const [failureMessage, setFailureMessage] = useState('')
  const [isSearching, setIsSearching] = useState(false)
  const floorOptions = filters?.floorsByBuilding[search.building] ?? []
  const submittedCriteria = search.submitted
  const [defaultMoment] = useState(defaultSearchMoment)
  const termNotice = filters ? outOfTermNotice(filters.metadata) : null

  useEffect(() => {
    let active = true
    fetchAvailabilityFilters()
      .then((loadedFilters) => {
        if (active) setFilters(loadedFilters)
      })
      .catch((error: unknown) => {
        if (active) {
          setFilterError(error instanceof Error ? error.message : 'Could not load schedule filters.')
        }
      })
    return () => {
      active = false
    }
  }, [])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!filters) {
      setFilterError('Schedule filters are not available yet. Make sure the backend is running.')
      return
    }

    const validationErrors = validateSearch(
      {
        building: search.building,
        day: search.day,
        time: search.time,
        floor: search.floor,
      },
      {
        buildings: filters.buildings,
        days: filters.days.map((option) => option.value),
        floors: floorOptions,
      },
    )

    setErrors(validationErrors)

    if (Object.keys(validationErrors).length > 0) {
      setSubmittedSearch(null)
      return
    }

    const resolvedTime = normalizeSearchTime(search.time)
    const criteria = {
      building: search.building,
      day: search.day,
      time: resolvedTime,
      floor: search.floor,
    }
    setSubmittedSearch(criteria)
    setIsSearching(true)
    setFailureMessage('')

    try {
      const result = await fetchAvailableRooms(criteria)
      setRooms(result.rooms)
      setAvailabilityByRoomId(result.availabilityByRoomId)
      setSearchResults(result.rooms, result.availabilityByRoomId)
      setResultStatus(result.rooms.length > 0 ? 'ready' : 'no-match')
    } catch (error) {
      setRooms([])
      setAvailabilityByRoomId({})
      setResultStatus('failed')
      setFailureMessage(
        error instanceof Error ? error.message : 'The schedule service did not respond.',
      )
    } finally {
      setIsSearching(false)
    }
  }

  return (
    <AppLayout>
      <div className="spaces-page">
        <header className="spaces-intro">
          <p className="spaces-intro__eyebrow">Campus spaces</p>
          <h1>Find a Study Space</h1>
          <p className="spaces-intro__description">
            Choose a building and time. Find classrooms with a gap in the course schedule.
          </p>
        </header>

        <section className="spaces-search" aria-labelledby="spaces-search-title">
          <h2 id="spaces-search-title">Search by building and day</h2>
          <p className="spaces-search__description">
            Choose where and when you would like to study.
          </p>
          <p className="spaces-search__hint" id={SCHEDULE_HINT_ID}>
            {filters
              ? `${filters.metadata.coverageNote} ${filters.metadata.totalRooms} rooms and ${filters.metadata.totalSections} class sections are included.`
              : 'Loading buildings, floors, and schedule information…'}
          </p>
          {termNotice && <p className="spaces-search__error" role="status">{termNotice}</p>}
          {filterError && <p className="spaces-search__error" role="alert">{filterError}</p>}

          <form className="spaces-search__form" noValidate onSubmit={handleSubmit}>
            <div className="spaces-search__field">
              <label htmlFor="spaces-building">Building</label>
              <select
                id="spaces-building"
                name="building"
                value={search.building}
                required
                aria-invalid={Boolean(errors.building)}
                aria-describedby={errors.building ? 'spaces-building-error' : undefined}
                onChange={(event) => {
                  setBuilding(event.target.value)
                  setErrors((currentErrors) => ({
                    ...currentErrors,
                    building: undefined,
                    floor: undefined,
                  }))
                }}
              >
                <option value="">Select a building</option>
                {(filters?.buildings ?? []).map((buildingOption) => (
                  <option key={buildingOption} value={buildingOption}>
                    {buildingOption}
                  </option>
                ))}
              </select>
              {errors.building && (
                <p className="spaces-search__error" id="spaces-building-error" role="alert">
                  {errors.building}
                </p>
              )}
            </div>

            <div className="spaces-search__field">
              <label htmlFor="spaces-floor">Floor</label>
              <select
                id="spaces-floor"
                name="floor"
                value={search.floor}
                disabled={!search.building}
                aria-invalid={Boolean(errors.floor)}
                aria-describedby={errors.floor ? 'spaces-floor-error spaces-floor-hint' : 'spaces-floor-hint'}
                onChange={(event) => {
                  setFloor(event.target.value)
                  setErrors((currentErrors) => ({
                    ...currentErrors,
                    floor: undefined,
                  }))
                }}
              >
                <option value="">Any floor</option>
                {floorOptions.map((floorOption) => (
                  <option key={floorOption} value={floorOption}>
                    Floor {floorOption}
                  </option>
                ))}
              </select>
              <p className="spaces-search__hint" id="spaces-floor-hint">
                {search.building
                  ? 'Optional.'
                  : 'Select a building before choosing a floor.'}
              </p>
              {errors.floor && (
                <p className="spaces-search__error" id="spaces-floor-error" role="alert">
                  {errors.floor}
                </p>
              )}
            </div>

            <div className="spaces-search__field">
              <label htmlFor="spaces-day">Day</label>
              <select
                id="spaces-day"
                name="day"
                value={search.day}
                required
                aria-invalid={Boolean(errors.day)}
                aria-describedby={
                  errors.day
                    ? `spaces-day-error ${SCHEDULE_HINT_ID}`
                    : SCHEDULE_HINT_ID
                }
                onChange={(event) => {
                  setDay(event.target.value)
                  setErrors((currentErrors) => ({
                    ...currentErrors,
                    day: undefined,
                  }))
                }}
              >
                <option value="">Select a day</option>
                {(filters?.days ?? []).map((dayOption) => (
                  <option key={dayOption.value} value={dayOption.value}>
                    {dayOption.label}
                  </option>
                ))}
              </select>
              {errors.day && (
                <p className="spaces-search__error" id="spaces-day-error" role="alert">
                  {errors.day}
                </p>
              )}
            </div>

            <div className="spaces-search__field">
              <label htmlFor="spaces-time">Time</label>
              <input
                id="spaces-time"
                name="time"
                type="time"
                min="07:00"
                max="22:59"
                step="60"
                required
                value={search.time}
                aria-invalid={Boolean(errors.time)}
                aria-describedby={
                  errors.time
                    ? `spaces-time-error ${SCHEDULE_HINT_ID}`
                    : SCHEDULE_HINT_ID
                }
                onChange={(event) => {
                  setTime(event.target.value)
                  setErrors((currentErrors) => ({
                    ...currentErrors,
                    time: undefined,
                  }))
                }}
              />
              <p className="spaces-search__hint">
                {defaultMoment.adjustment === 'after-close'
                  ? `Today’s search hours have ended. Defaulting to ${defaultMoment.dayLabel} at 7:00 AM.`
                  : defaultMoment.adjustment === 'before-open'
                    ? 'Search hours have not started. Defaulting to today at 7:00 AM.'
                    : 'Defaults to the current New York time. Search from 7:00 AM to 11:00 PM.'}
              </p>
              {errors.time && (
                <p className="spaces-search__error" id="spaces-time-error" role="alert">
                  {errors.time}
                </p>
              )}
            </div>

            <div className="spaces-search__actions">
              <button className="spaces-search__submit" type="submit" disabled={!filters || isSearching}>
                {isSearching ? 'Searching…' : 'Find Spaces'}
              </button>
            </div>
          </form>
        </section>

        {resultStatus && submittedCriteria && (
          <RoomResults
            rooms={rooms}
            criteria={submittedCriteria}
            availabilityByRoomId={availabilityByRoomId}
            resultStatus={resultStatus}
            failureMessage={failureMessage}
          />
        )}
      </div>
    </AppLayout>
  )
}

export default SpacesPage
