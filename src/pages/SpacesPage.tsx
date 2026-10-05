import { useState, type FormEvent } from 'react'
import AppLayout from '../components/AppLayout'
import RoomResults from '../components/RoomResults'
import { MOCK_ROOM_RESULTS } from '../data/mockRooms'

type SearchCriteria = {
  building: string
  time: string
}

type SearchErrors = {
  building?: string
  time?: string
}

// Temporary frontend choices; replace these with the team's supported building data.
const TEMPORARY_BUILDING_OPTIONS = [
  'North Building',
  'West Building',
  'Thomas Hunter Hall',
]

function SpacesPage() {
  const [building, setBuilding] = useState('')
  const [time, setTime] = useState('')
  const [errors, setErrors] = useState<SearchErrors>({})
  const [submittedCriteria, setSubmittedCriteria] = useState<SearchCriteria | null>(null)
  const matchingRooms = submittedCriteria
    ? MOCK_ROOM_RESULTS.filter((room) => room.building === submittedCriteria.building)
    : []

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const validationErrors: SearchErrors = {}

    if (!building) {
      validationErrors.building = 'Please select a building.'
    }

    if (!time) {
      validationErrors.time = 'Please choose a time.'
    }

    setErrors(validationErrors)

    if (Object.keys(validationErrors).length > 0) {
      setSubmittedCriteria(null)
      return
    }

    setSubmittedCriteria({ building, time })
  }

  return (
    <AppLayout>
      <div className="spaces-page">
        <header className="spaces-intro">
          <p className="spaces-intro__eyebrow">Hunter College</p>
          <h1>Find a Study Space</h1>
          <p className="spaces-intro__description">
            Find available Hunter classrooms and study spaces by building and time.
          </p>
        </header>

        <section className="spaces-search" aria-labelledby="spaces-search-title">
          <h2 id="spaces-search-title">Search by building and time</h2>
          <p className="spaces-search__description">
            Choose where and when you would like to study.
          </p>

          <form className="spaces-search__form" noValidate onSubmit={handleSubmit}>
            <div className="spaces-search__field">
              <label htmlFor="spaces-building">Building</label>
              <select
                id="spaces-building"
                name="building"
                value={building}
                required
                aria-invalid={Boolean(errors.building)}
                aria-describedby={errors.building ? 'spaces-building-error' : undefined}
                onChange={(event) => {
                  setBuilding(event.target.value)
                  setErrors((currentErrors) => ({
                    ...currentErrors,
                    building: undefined,
                  }))
                  setSubmittedCriteria(null)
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
              <label htmlFor="spaces-time">Time</label>
              <input
                id="spaces-time"
                name="time"
                type="time"
                value={time}
                required
                aria-invalid={Boolean(errors.time)}
                aria-describedby={errors.time ? 'spaces-time-error' : undefined}
                onChange={(event) => {
                  setTime(event.target.value)
                  setErrors((currentErrors) => ({
                    ...currentErrors,
                    time: undefined,
                  }))
                  setSubmittedCriteria(null)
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

        {submittedCriteria && (
          <RoomResults
            rooms={matchingRooms}
            building={submittedCriteria.building}
            time={submittedCriteria.time}
          />
        )}
      </div>
    </AppLayout>
  )
}

export default SpacesPage