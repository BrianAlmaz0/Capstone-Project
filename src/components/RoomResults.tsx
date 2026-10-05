import type { RoomResult } from '../types/room'
import RoomCard from './RoomCard'

type RoomResultsProps = {
  rooms: readonly RoomResult[]
  building: string
  time: string
}

function formatTime(time: string): string {
  const [hourText, minuteText] = time.split(':')
  const hour = Number(hourText)
  const displayHour = hour % 12 || 12
  const period = hour < 12 ? 'AM' : 'PM'

  return `${displayHour}:${minuteText} ${period}`
}

function RoomResults({ rooms, building, time }: RoomResultsProps) {
  const resultLabel = rooms.length === 1 ? 'sample space' : 'sample spaces'

  return (
    <section className="room-results" aria-labelledby="room-results-title">
      <header className="room-results__header">
        <h2 id="room-results-title">
          {rooms.length} {resultLabel}
        </h2>
        <p>
          For {building} at <time dateTime={time}>{formatTime(time)}</time>
        </p>
      </header>

      <p className="room-results__development-note">
        Development sample data is filtered by building only. Time is context, not
        availability; these are not live results.
      </p>

      {rooms.length > 0 ? (
        <div className="room-results__list">
          {rooms.map((room) => (
            <RoomCard key={`${room.building}-${room.roomName}`} room={room} />
          ))}
        </div>
      ) : (
        <div className="room-results__empty" role="status">
          <h3>No sample rooms match this building.</h3>
          <p>
            Live room availability has not been checked. Matching rooms will depend
            on the backend data.
          </p>
        </div>
      )}
    </section>
  )
}

export default RoomResults