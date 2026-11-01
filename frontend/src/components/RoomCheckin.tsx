import { useRef } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../state/auth'
import { CheckinCount, useCheckins } from '../state/checkins'
import { localEnd } from '../utils/sessionTime'
import ActiveCheckin from './checkin/ActiveCheckin'
import CheckinDialog from './checkin/CheckinDialog'
import PlannedSessionList from './checkin/PlannedSessionList'
import type { CheckinsState } from './checkin/types'
import { useCheckinWorkflow } from './checkin/useCheckinWorkflow'

export { ActiveCheckin, localEnd }

type RoomCheckinPanelProps = { roomId: string; checkins: CheckinsState }

function RoomCheckinPanel({ roomId, checkins }: RoomCheckinPanelProps) {
  const { user } = useAuth()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const workflow = useCheckinWorkflow(roomId, checkins, dialogRef)
  const { currentWindow, own, hasOtherCheckin } = workflow
  const blockedByClass = currentWindow && !currentWindow.maxMinutes && !workflow.isClosed

  return <section className="room-checkin">
    <h2>Use this room</h2>
    <CheckinCount roomId={roomId} />
    <p>
      Check in now so others can see live activity, or plan a future study session.
      Plans do not reserve a room.
    </p>
    {currentWindow?.nextClass && <p>Next class today: {currentWindow.nextClass.startTime}</p>}
    {user
      ? <button onClick={workflow.openDialog}>Check in</button>
      : <Link to="/login">Log in to check in</Link>}
    {blockedByClass && <p>A class is happening now or begins too soon for a live check-in.</p>}
    {!currentWindow && (
      <p>Current schedule could not be loaded. Future times may still be available.</p>
    )}
    {own && checkins.mine && <p>You’re checked in until {localEnd(checkins.mine.endsAt)}.</p>}
    <PlannedSessionList
      plans={workflow.plans}
      busy={workflow.busy}
      canCheckInNow={Boolean(currentWindow?.maxMinutes) && !hasOtherCheckin}
      onArrive={workflow.arriveForPlan}
      onCancel={workflow.cancelPlanned}
    />
    <CheckinDialog dialogRef={dialogRef} workflow={workflow} />
  </section>
}

export default function RoomCheckin({ roomId }: { roomId: string }) {
  const checkins = useCheckins()
  if (!checkins) return null
  return <RoomCheckinPanel roomId={roomId} checkins={checkins} />
}
