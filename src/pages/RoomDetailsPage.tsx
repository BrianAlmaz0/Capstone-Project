import { Link, useParams } from 'react-router-dom'
import AppLayout from '../components/AppLayout'
import AvailabilitySummary, {
  availabilityStatusClass,
  availabilityStatusLabel,
} from '../components/AvailabilitySummary'
import { findSampleAvailability } from '../data/sampleAvailability'
import { getRoomById } from '../data/mockRooms'
import { useStudentWorkflow } from '../state/studentWorkflow'
import { toAvailabilityDisplay } from '../utils/availabilityDisplay'

const DEMONSTRATION_NOTE =
  'Demonstration schedule only. This is not an official Hunter College schedule or a live result.'

function RoomDetailsPage() {
  const { roomId } = useParams()
  const room = roomId ? getRoomById(roomId) : undefined
  const { search, isFavorite, toggleFavorite } = useStudentWorkflow()
  const hasOptionalDetails = room?.capacity !== undefined || (room?.features?.length ?? 0) > 0
  const availabilityDisplay = toAvailabilityDisplay(
    search.submitted,
    room && search.submitted
      ? findSampleAvailability(room.id, search.submitted.day, search.submitted.time)
      : null,
  )

  return (
    <AppLayout>
      <div className="room-details">
        <Link className="room-details__back" to="/spaces">
          Back to results
        </Link>

        {room ? (
          <article className="room-details__card">
            <header className="room-details__header">
              <h1>
                {room.building} — {room.roomName}
              </h1>
              <span className={availabilityStatusClass(availabilityDisplay)}>
                {availabilityStatusLabel(availabilityDisplay)}
              </span>
            </header>

            <dl className="room-details__facts">
              <div>
                <dt>Building</dt>
                <dd>{room.building}</dd>
              </div>
              <div>
                <dt>Floor</dt>
                <dd>{room.floor === null ? 'Not listed' : room.floor}</dd>
              </div>
              <div>
                <dt>Room number</dt>
                <dd>{room.roomName}</dd>
              </div>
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
            </dl>

            {!hasOptionalDetails && (
              <p className="room-details__missing">
                Capacity and features are not listed for this sample room.
              </p>
            )}

            <section aria-labelledby="room-availability-title">
              <AvailabilitySummary
                display={availabilityDisplay}
                variant="detail"
                sourceNote={DEMONSTRATION_NOTE}
              />
            </section>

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
          </article>
        ) : (
          <div className="room-results__empty" role="status">
            <h1>This room is unavailable.</h1>
            <p>This room is not in the current room list. No room request was sent.</p>
          </div>
        )}
      </div>
    </AppLayout>
  )
}

export default RoomDetailsPage
