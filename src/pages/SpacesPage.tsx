import { useState, type FormEvent } from 'react'
import AppLayout from '../components/AppLayout'
import RoomResults from '../components/RoomResults'
import { findSampleAvailability, SAMPLE_DAY_OPTIONS } from '../data/sampleAvailability'
import { MOCK_ROOM_RESULTS } from '../data/mockRooms'
import { useStudentWorkflow } from '../state/studentWorkflow'
import type { RoomAvailability } from '../types/availability'
import { classifyRoomQuery, listedFloors, normalizeSearchTime, validateSearch } from '../utils/search'

// Temporary frontend choices; replace these with the team's supported building data.
const TEMPORARY_BUILDING_OPTIONS = [
  'North Building',
  'West Building',
  'Thomas Hunter Hall',
]

const SAMPLE_SCHEDULE_HINT_ID = 'spaces-sample-hint'

function SpacesPage() {
  const { search, setBuilding, setDay, setTime, setFloor, setSubmittedSearch } =
    useStudentWorkflow()
  const [errors, setErrors] = useState<ReturnType<typeof validateSearch>>({})
  const floorOptions = listedFloors(MOCK_ROOM_RESULTS, search.building)
  const submittedCriteria = search.submitted
  const roomQuery = submittedCriteria
    ? classifyRoomQuery(MOCK_ROOM_RESULTS, {
        building: submittedCriteria.building,
        floor: submittedCriteria.floor,
      })
    : null
  const availabilityByRoomId: Record<string, RoomAvailability | null> = {}

  if (submittedCriteria && roomQuery) {
    for (const room of roomQuery.rooms) {
      availabilityByRoomId[room.id] = findSampleAvailability(
        room.id,
        submittedCriteria.day,
        submittedCriteria.time,
      )
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const validationErrors = validateSearch(
      {
        building: search.building,
        day: search.day,
        time: search.time,
        floor: search.floor,
      },
      {
        buildings: TEMPORARY_BUILDING_OPTIONS,
        days: SAMPLE_DAY_OPTIONS.map((option) => option.value),
        floors: floorOptions,
      },
    )

    setErrors(validationErrors)

    if (Object.keys(validationErrors).length > 0) {
      setSubmittedSearch(null)
      return
    }

    setSubmittedSearch({
      building: search.building,
      day: search.day,
      time: normalizeSearchTime(search.time),
      floor: search.floor,
    })
  }

  return (
    <AppLayout>
      <div className="spaces-page">
        <header className="spaces-intro">
          <p className="spaces-intro__eyebrow">Hunter College</p>
          <h1>Find a Study Space</h1>
          <p className="spaces-intro__description">
            Find study spaces by building, day, and time. Availability on this page
            comes from a demonstration schedule.
          </p>
        </header>

        <section className="spaces-search" aria-labelledby="spaces-search-title">
          <h2 id="spaces-search-title">Search by building, day, and time</h2>
          <p className="spaces-search__description">
            Choose where and when you would like to study.
          </p>
          <p className="spaces-search__hint" id={SAMPLE_SCHEDULE_HINT_ID}>
            Demonstration schedules are included for some rooms on Monday and
            Wednesday at 9:00 AM, 2:00 PM, and 4:00 PM. They are not official Hunter
            College schedules. A room with no matching sample leaves its schedule blank.
          </p>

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
                {TEMPORARY_BUILDING_OPTIONS.map((buildingOption) => (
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
                  ? 'Optional. Rooms without a listed floor stay out of a specific floor search.'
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
                    ? `spaces-day-error ${SAMPLE_SCHEDULE_HINT_ID}`
                    : SAMPLE_SCHEDULE_HINT_ID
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
                {SAMPLE_DAY_OPTIONS.map((dayOption) => (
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
                value={search.time}
                required
                aria-invalid={Boolean(errors.time)}
                aria-describedby={
                  errors.time
                    ? `spaces-time-error ${SAMPLE_SCHEDULE_HINT_ID}`
                    : SAMPLE_SCHEDULE_HINT_ID
                }
                onChange={(event) => {
                  setTime(event.target.value)
                  setErrors((currentErrors) => ({
                    ...currentErrors,
                    time: undefined,
                  }))
                }}
              />
              {errors.time && (
                <p className="spaces-search__error" id="spaces-time-error" role="alert">
                  {errors.time}
                </p>
              )}
            </div>

            <div className="spaces-search__actions">
              <button className="spaces-search__submit" type="submit">
                Find Available Spaces
              </button>
            </div>
          </form>
        </section>

        {roomQuery && submittedCriteria && (
          <RoomResults
            rooms={roomQuery.rooms}
            criteria={submittedCriteria}
            availabilityByRoomId={availabilityByRoomId}
            resultStatus={roomQuery.status}
          />
        )}
      </div>
    </AppLayout>
  )
}

export default SpacesPage
