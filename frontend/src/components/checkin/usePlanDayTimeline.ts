import { useEffect, useState } from 'react'
import { getPlanDay, type PlanDayTimeline } from '../../api/plans'

export function usePlanDayTimeline(
  roomId: string,
  date: string,
  enabled: boolean,
  onError: (message: string) => void,
) {
  const [timeline, setTimeline] = useState<PlanDayTimeline | null>(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!enabled) {
      setTimeline(null)
      setLoading(false)
      return
    }
    let live = true
    setTimeline(null)
    setLoading(true)
    getPlanDay(roomId, date).then((value) => {
      if (live) setTimeline(value)
    }).catch((error) => {
      if (live) onError(error instanceof Error ? error.message : 'The room schedule could not be loaded.')
    }).finally(() => {
      if (live) setLoading(false)
    })
    return () => { live = false }
  }, [roomId, date, enabled, onError])

  return { timeline, loading }
}
