import type { RoomResult } from '../types/room'
import { formatClockTime } from '../utils/time'

function RoomSchedule({ room }: { room: RoomResult }) {
  return (
    <section className="room-card__schedule" aria-label={`${room.roomName} schedule`}>
      <div className="room-card__schedule-heading">
        <h4>Classes that day</h4>
        <span>{room.schedule?.length ?? 0}</span>
      </div>
      {room.schedule && room.schedule.length > 0 ? (
        <ol>
          {room.schedule.map((item) => (
            <li
              className={`is-${item.state}`}
              key={`${item.classNumber}-${item.startTime}-${item.endTime}`}
            >
              <p className="room-card__schedule-time">
                <time>{formatClockTime(item.startTime)}</time>–<time>{formatClockTime(item.endTime)}</time>
                {item.state === 'current' && <span>In progress</span>}
              </p>
              <p className="room-card__schedule-course">
                {item.subjectCode} — {item.courseTopic}
              </p>
              <p>
                {item.instructors.length > 0
                  ? item.instructors.join(', ')
                  : 'Instructor not listed'}
              </p>
            </li>
          ))}
        </ol>
      ) : (
        <p>No classes are listed for this room on the selected day.</p>
      )}
    </section>
  )
}

export default RoomSchedule
