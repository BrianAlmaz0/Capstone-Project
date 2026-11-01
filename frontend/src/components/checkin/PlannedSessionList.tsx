import type { PlannedSession } from '../../api/plans'
import { localEnd, planDayLabel } from '../../utils/sessionTime'

const ARRIVAL_WINDOW_MS = 15 * 60_000

type PlannedSessionListProps = {
  plans: PlannedSession[]
  busy: boolean
  canCheckInNow: boolean
  onArrive: (plan: PlannedSession) => void
  onCancel: (plan: PlannedSession) => void
}

// A plan can be turned into a live check-in from 15 minutes before it starts until it ends.
function isArrivalOpen(plan: PlannedSession): boolean {
  const now = Date.now()
  return now >= Date.parse(plan.startsAt) - ARRIVAL_WINDOW_MS && now < Date.parse(plan.endsAt)
}

export default function PlannedSessionList({
  plans,
  busy,
  canCheckInNow,
  onArrive,
  onCancel,
}: PlannedSessionListProps) {
  if (plans.length === 0) return null

  return <div className="planned-sessions" aria-label="Your planned sessions in this room">
    <h3>Your upcoming plans</h3>
    {plans.map((plan) => <div className="planned-session" key={plan.id}>
      <span>
        <strong>{planDayLabel(plan.startsAt)}</strong>
        {' · '}{localEnd(plan.startsAt)}–{localEnd(plan.endsAt)}
      </span>
      <div className="planned-session__actions">
        {isArrivalOpen(plan) && <button
          disabled={busy || !canCheckInNow}
          onClick={() => onArrive(plan)}
        >I’m here — check in</button>}
        <button disabled={busy} onClick={() => onCancel(plan)}>Cancel plan</button>
      </div>
    </div>)}
  </div>
}
