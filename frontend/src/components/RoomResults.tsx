import { getSampleDayLabel } from '../data/sampleAvailability'
import type { SearchCriteria } from '../state/studentWorkflow'
import type { RoomAvailability } from '../types/availability'
import type { RoomResult } from '../types/room'
import type { RoomQueryStatus } from '../utils/search'
import { toAvailabilityDisplay } from '../utils/availabilityDisplay'
import { formatClockTime } from '../utils/time'
import RoomCard from './RoomCard'

type RoomResultsProps = {
  rooms: readonly RoomResult[]
  criteria: SearchCriteria
  availabilityByRoomId: Readonly<Record<string, RoomAvailability | null>>
  resultStatus: RoomQueryStatus
  failureMessage?: string
}

function RoomResults({
  rooms,
  criteria,
  availabilityByRoomId,
  resultStatus,
  failureMessage,
}: RoomResultsProps) {
  const resultLabel = rooms.length === 1 ? 'sample space' : 'sample spaces'
  const floorLabel = criteria.floor ? `, floor ${criteria.floor}` : ''

  return (
    <section className="room-results" aria-labelledby="room-results-title" aria-live="polite">
      <header className="room-results__header">
        <h2 id="room-results-title">
          {resultStatus === 'ready' ? `${rooms.length} ${resultLabel}` : 'No rooms to show'}
        </h2>
        <p>
          For {criteria.building}
          {floorLabel} on {getSampleDayLabel(criteria.day)} at{' '}
          <time dateTime={criteria.time}>{formatClockTime(criteria.time)}</time>
        </p>
      </header>

      <p className="room-results__development-note">
        Availability is read from a fixed demonstration schedule for the selected day
        and time. It is not an official Hunter College schedule, and it is not a live
        result.
      </p>

      {resultStatus === 'failed' ? (
        <div className="room-results__alert" role="alert">
          <h3>The room request failed.</h3>
          <p>
            {failureMessage ??
              'Room information could not be loaded. Sample rooms are not shown in its place.'}
          </p>
        </div>
      ) : resultStatus === 'source-empty' ? (
        <div className="room-results__empty" role="status">
          <h3>Room data is unavailable.</h3>
          <p>
            This building has no rooms in the current sample list. The search itself
            did not fail.
          </p>
        </div>
      ) : resultStatus === 'no-match' ? (
        <div className="room-results__empty" role="status">
          <h3>No rooms match this search.</h3>
          <p>
            Rooms are listed for this building, but none match the selected floor.
            Rooms without a listed floor are not included in a floor search.
          </p>
        </div>
      ) : (
        <div className="room-results__list">
          {rooms.map((room) => (
            <RoomCard
              key={room.id}
              room={room}
              availabilityDisplay={toAvailabilityDisplay(
                criteria,
                availabilityByRoomId[room.id] ?? null,
              )}
            />
          ))}
        </div>
      )}
    </section>
  )
}

export default RoomResults
