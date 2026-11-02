import { Link } from 'react-router-dom'
import { CheckinCount } from '../state/checkins'
import { useStudentWorkflow } from '../state/studentWorkflow'
import type { AvailabilityDisplay } from '../types/availability'
import type { RoomResult } from '../types/room'
import {
  availabilityStatusClass,
  availabilityStatusLabel,
  availabilityToneClass,
} from '../utils/availabilityStatus'
import AvailabilitySummary from './AvailabilitySummary'
import RoomSchedule from './RoomSchedule'

type RoomCardProps = {
  room: RoomResult
  availabilityDisplay: AvailabilityDisplay
}

function RoomCard({ room, availabilityDisplay }: RoomCardProps) {
  const { isFavorite, toggleFavorite } = useStudentWorkflow()
  const saved = isFavorite(room.id)
  const freeForRestOfDay =
    availabilityDisplay.kind === 'ready' &&
    availabilityDisplay.availability.status === 'available' &&
    availabilityDisplay.availability.nextClassStart === null
  const availabilityTone = availabilityToneClass(availabilityDisplay)
  const showSchedule = !freeForRestOfDay && room.schedule !== undefined

  return (
    <article className="room-card">
      <Link className="room-card__link" to={`/spaces/rooms/${room.id}`}>
        <div className="room-card__heading">
          <h3>{room.roomName}</h3>
          <p className="room-card__building">{room.building}</p>
        </div>
        <p className="room-card__floor">
          {room.floor === null ? 'Floor not listed' : `Floor ${room.floor}`}
        </p>
        <span className={availabilityStatusClass(availabilityDisplay)}>
          {availabilityStatusLabel(availabilityDisplay)}
        </span>
        <div className={`room-card__availability-summary ${availabilityTone}`}>
          <AvailabilitySummary display={availabilityDisplay} />
        </div>
        <CheckinCount roomId={room.id} />
        {showSchedule && <RoomSchedule room={room} />}
      </Link>
      <div className="room-card__actions">
        <Link className="room-card__updates" to={`/spaces/rooms/${room.id}#room-updates`}>
          Room updates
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
      </div>
    </article>
  )
}

export default RoomCard
