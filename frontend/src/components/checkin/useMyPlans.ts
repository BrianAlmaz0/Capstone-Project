import { useCallback, useEffect, useState } from 'react'
import { getMyPlans, type PlannedSession } from '../../api/plans'

function plansInRoom(plans: PlannedSession[], roomId: string): PlannedSession[] {
  return plans.filter((item) => item.roomId === roomId)
}

// The signed-in student's planned sessions in one room.
export function useMyPlans(roomId: string, token: string | null) {
  const [plans, setPlans] = useState<PlannedSession[]>([])

  const reloadPlans = useCallback(async () => {
    if (!token) return
    setPlans(plansInRoom(await getMyPlans(token), roomId))
  }, [roomId, token])

  useEffect(() => {
    if (!token) return
    getMyPlans(token)
      .then((data) => setPlans(plansInRoom(data, roomId)))
      .catch(() => {})
  }, [roomId, token])

  return { plans, reloadPlans }
}
