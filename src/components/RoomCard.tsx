import type { RoomResult } from '../types/room'

type RoomCardProps = {
  room: RoomResult
}

function RoomCard({ room }: RoomCardProps) {
  return (
    <article className="room-card">
      <div className="room-card__heading">
        <h3>Room {room.roomName}</h3>
        <span className="room-card__availability">{room.availability}</span>
      </div>
      <p>{room.building}</p>
    </article>
  )
}

export default RoomCard