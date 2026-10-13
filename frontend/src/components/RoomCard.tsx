import { Link } from 'react-router-dom'
import { useStudentWorkflow } from '../state/studentWorkflow'
import type { AvailabilityDisplay } from '../types/availability'
import type { RoomResult } from '../types/room'
import AvailabilitySummary, {
  availabilityStatusClass,
  availabilityStatusLabel,
} from './AvailabilitySummary'

type RoomCardProps = {
  room: RoomResult
  availabilityDisplay: AvailabilityDisplay
}

function RoomCard({ room, availabilityDisplay }: RoomCardProps) {
  const { isFavorite, toggleFavorite } = useStudentWorkflow()
  const saved = isFavorite(room.id)

  return (
    <article className="room-card">
      <Link className="room-card__link" to={`/spaces/rooms/${room.id}`}>
        <div className="room-card__heading">
          <h3>
            {room.building} — {room.roomName}
          </h3>
          <span className={availabilityStatusClass(availabilityDisplay)}>
            {availabilityStatusLabel(availabilityDisplay)}
          </span>
        </div>
        <p>{room.floor === null ? 'Floor not listed' : `Floor ${room.floor}`}</p>
        <AvailabilitySummary display={availabilityDisplay} />
      </Link>
      <button
        className="room-card__favorite"
        type="button"
        aria-pressed={saved}
        aria-label={
          saved
            ? `Remove room ${room.roomName} from saved spaces`
            : `Save room ${room.roomName}`
        }
        onClick={() => toggleFavorite(room.id)}
      >
        {saved ? 'Saved' : 'Save'}
      </button>
    </article>
  )
}

export default RoomCard
