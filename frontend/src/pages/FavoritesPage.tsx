import { Link } from 'react-router-dom'
import AppLayout from '../components/AppLayout'
import RoomCard from '../components/RoomCard'
import { useStudentWorkflow } from '../state/studentWorkflow'
import type { RoomResult } from '../types/room'
import { toAvailabilityDisplay } from '../utils/availabilityDisplay'
import { getDayLabel } from '../utils/day'
import { formatClockTime } from '../utils/time'

function FavoritesPage() {
  const { favoriteIds, search, roomsById, availabilityByRoomId } = useStudentWorkflow()
  const favoriteRooms = favoriteIds
    .map((roomId) => roomsById[roomId])
    .filter((room): room is RoomResult => room !== undefined)
  const missingFavoriteIds = favoriteIds.filter((roomId) => roomsById[roomId] === undefined)

  return (
    <AppLayout>
      <div className="favorites-page">
        <header className="spaces-intro">
          <p className="spaces-intro__eyebrow">Hunter College</p>
          <h1>Saved spaces</h1>
          <p className="spaces-intro__description">
            Rooms you save stay on this page during the current visit. They are kept
            in this browser session only and are not stored on an account.
          </p>
        </header>

        {search.submitted && favoriteRooms.length > 0 && (
          <p className="room-results__development-note">
            Availability uses the latest search: {getDayLabel(search.submitted.day)} at{' '}
            {formatClockTime(search.submitted.time)}.
          </p>
        )}

        {missingFavoriteIds.length > 0 && (
          <div className="room-results__empty" role="status">
            <h2>Some saved rooms are unavailable.</h2>
            <p>Those rooms are not in the current room list, so they cannot be opened.</p>
          </div>
        )}

        {favoriteRooms.length > 0 ? (
          <div className="room-results__list favorites-page__list">
            {favoriteRooms.map((room) => (
              <RoomCard
                key={room.id}
                room={room}
                availabilityDisplay={toAvailabilityDisplay(
                  search.submitted,
                  availabilityByRoomId[room.id] ?? null,
                )}
              />
            ))}
          </div>
        ) : missingFavoriteIds.length === 0 ? (
          <div className="room-results__empty" role="status">
            <h2>No saved spaces yet.</h2>
            <p>Save a room from search results or its details page.</p>
            <Link className="favorites-page__search-link" to="/spaces">
              Find a space
            </Link>
          </div>
        ) : null}
      </div>
    </AppLayout>
  )
}

export default FavoritesPage
