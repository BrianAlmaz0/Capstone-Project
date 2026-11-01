import { Link, useParams } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { getRoom } from '../api/rooms'
import type { RoomResult } from '../types/room'
import RoomCheckin from '../components/RoomCheckin'
import RoomDiscussion from '../components/RoomDiscussion'
import AppLayout from '../components/AppLayout'
import AvailabilitySummary from '../components/AvailabilitySummary'
import RoomSchedule from '../components/RoomSchedule'
import { useStudentWorkflow } from '../state/studentWorkflow'
import { toAvailabilityDisplay } from '../utils/availabilityDisplay'
import {
  availabilityStatusClass,
  availabilityStatusLabel,
  availabilityToneClass,
} from '../utils/availabilityStatus'

function RoomDetailsPage() {
  const { roomId } = useParams()
  const { search, roomsById, availabilityByRoomId, isFavorite, toggleFavorite } =
    useStudentWorkflow()
  const [loadedRoom, setLoadedRoom] = useState<RoomResult | null>(null)
  const [missingRoomId, setMissingRoomId] = useState<string | null>(null)
  useEffect(() => {
    if (!roomId || roomsById[roomId]) return
    let live = true
    async function loadRoom(id: string) {
      try {
        const data = await getRoom(id)
        if (!live) return
        setLoadedRoom({
          id: data._id,
          roomName: data.room,
          building: data.building,
          floor: data.floor,
        })
      } catch {
        if (live) setMissingRoomId(id)
      }
    }
    void loadRoom(roomId)
    return () => { live = false }
  }, [roomId, roomsById])
  const room = roomId ? roomsById[roomId] ?? (loadedRoom?.id === roomId ? loadedRoom : undefined) : undefined
  const isLoading = Boolean(roomId) && !room && missingRoomId !== roomId
  const hasOptionalDetails = room?.capacity !== undefined || (room?.features?.length ?? 0) > 0
  const availabilityDisplay = toAvailabilityDisplay(
    search.submitted,
    room ? availabilityByRoomId[room.id] ?? null : null,
  )
  const freeForRestOfDay =
    availabilityDisplay.kind === 'ready' &&
    availabilityDisplay.availability.status === 'available' &&
    availabilityDisplay.availability.nextClassStart === null
  const availabilityTone = availabilityToneClass(availabilityDisplay)

  return (
    <AppLayout>
      <div className="room-details">
        <Link className="room-details__back" to="/spaces">
          Back to results
        </Link>

        {room ? (
          <div className="room-details__columns"><article className="room-details__card">
            <header className="room-details__header">
              <div>
                <p className="room-card__building">{room.building}</p>
                <h1>{room.roomName}</h1>
              </div>
              <span className={availabilityStatusClass(availabilityDisplay)}>
                {availabilityStatusLabel(availabilityDisplay)}
              </span>
            </header>

            <p className="room-card__floor">
              {room.floor === null ? 'Floor not listed' : `Floor ${room.floor}`}
            </p>

            <div className={`room-card__availability-summary ${availabilityTone}`}>
              <AvailabilitySummary display={availabilityDisplay} variant="detail" />
            </div>

            {hasOptionalDetails && <dl className="room-details__facts">
              {room.capacity !== undefined && (
                <div>
                  <dt>Capacity</dt>
                  <dd>{room.capacity}</dd>
                </div>
              )}
              {room.features && room.features.length > 0 && (
                <div>
                  <dt>Features</dt>
                  <dd>{room.features.join(', ')}</dd>
                </div>
              )}
            </dl>}

            {!freeForRestOfDay && room.schedule !== undefined && <RoomSchedule room={room} />}
            <RoomCheckin roomId={room.id} />

            <button
              className="room-card__favorite"
              type="button"
              aria-pressed={isFavorite(room.id)}
              aria-label={
                isFavorite(room.id)
                  ? `Remove room ${room.roomName} from saved spaces`
                  : `Save room ${room.roomName}`
              }
              onClick={() => toggleFavorite(room.id)}
            >
              {isFavorite(room.id) ? 'Saved' : 'Save'}
            </button>
          </article><RoomDiscussion key={room.id} roomId={room.id} /></div>
        ) : isLoading ? (
          <p className="room-results__empty" role="status">Loading room…</p>
        ) : (
          <div className="room-results__empty" role="status">
            <h1>This room is unavailable.</h1>
            <p>Return to search and select the room from the current schedule results.</p>
          </div>
        )}
      </div>
    </AppLayout>
  )
}

export default RoomDetailsPage
