import type { SearchCriteria } from '../state/studentWorkflow'
import { useEffect, useRef, useState } from 'react'
import type { RoomAvailability } from '../types/availability'
import type { RoomResult } from '../types/room'
import type { RoomQueryStatus } from '../utils/search'
import { toAvailabilityDisplay } from '../utils/availabilityDisplay'
import { formatClockTime } from '../utils/time'
import { getDayLabel } from '../utils/day'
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
  const headerRef = useRef<HTMLElement>(null)
  const [showBackToTop, setShowBackToTop] = useState(false)
  const resultLabel = criteria.time
    ? rooms.length === 1 ? 'available space' : 'available spaces'
    : rooms.length === 1 ? 'space' : 'spaces'
  const floorLabel = criteria.floor ? `, floor ${criteria.floor}` : ''

  useEffect(() => {
    function updateBackToTopVisibility() {
      setShowBackToTop((headerRef.current?.getBoundingClientRect().bottom ?? 0) < 0)
    }

    updateBackToTopVisibility()
    window.addEventListener('scroll', updateBackToTopVisibility, { passive: true })
    window.addEventListener('resize', updateBackToTopVisibility)
    return () => {
      window.removeEventListener('scroll', updateBackToTopVisibility)
      window.removeEventListener('resize', updateBackToTopVisibility)
    }
  }, [])

  function scrollToTop() {
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  return (
    <section className="room-results" aria-labelledby="room-results-title" aria-live="polite">
      <header className="room-results__header" ref={headerRef}>
        <h2 id="room-results-title">
          {resultStatus === 'ready' ? `${rooms.length} ${resultLabel}` : 'No rooms to show'}
        </h2>
        <p>
          For {criteria.building}
          {floorLabel} on {getDayLabel(criteria.day)}
          {criteria.time && (
            <> at <time dateTime={criteria.time}>{formatClockTime(criteria.time)}</time></>
          )}
        </p>
      </header>

      {resultStatus === 'failed' ? (
        <div className="room-results__alert" role="alert">
          <h3>The room request failed.</h3>
          <p>
            {failureMessage ??
              'Room information could not be loaded. Sample rooms are not shown in its place.'}
          </p>
        </div>
      ) : resultStatus === 'no-match' ? (
        <div className="room-results__empty" role="status">
          <h3>No rooms match this search.</h3>
          <p>No room is free at this time. Try another time or floor.</p>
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
      {showBackToTop && (
        <button
          aria-label="Back to top"
          className="room-results__back-to-top"
          type="button"
          onClick={scrollToTop}
        >
          <span className="room-results__back-to-top-arrow" aria-hidden="true">↑</span>
          <span>To top</span>
        </button>
      )}
    </section>
  )
}

export default RoomResults
