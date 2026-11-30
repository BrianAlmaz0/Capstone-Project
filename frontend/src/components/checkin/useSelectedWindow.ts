import { useEffect, useState } from 'react'
import type { SessionWindow } from '../../api/checkins'
import { getPlanWindow, getPlannedCount } from '../../api/plans'

// The window and planned-student count for the picked start time. "now" reuses the
// room's current window.
export function useSelectedWindow(
  roomId: string,
  date: string,
  time: string | null,
  currentWindow: SessionWindow | null,
  onError: (message: string) => void,
) {
  const [laterWindow, setLaterWindow] = useState<SessionWindow | null>(null)
  const [laterCount, setLaterCount] = useState(0)
  const [loading, setLoading] = useState(false)
  const isNow = time === 'now'

  useEffect(() => {
    // Leaving "now" starts the later-time count from zero.
    if (isNow || !time) {
      setLaterWindow(null)
      setLaterCount(0)
      setLoading(false)
      return
    }
    let live = true
    setLoading(true)

    async function loadSelectedWindow() {
      const data = await getPlanWindow(roomId, date, time as string)
      if (!live) return
      setLaterWindow(data)
      // The count is a nicety: if it can't load, show 0 rather than blocking the plan
      const count = data.startsAt
        ? await getPlannedCount(roomId, data.startsAt).catch(() => 0)
        : 0
      if (live) setLaterCount(count)
    }

    loadSelectedWindow().catch((e) => {
      if (live) onError(e instanceof Error ? e.message : 'That time could not be loaded.')
    }).finally(() => {
      if (live) setLoading(false)
    })
    return () => {
      live = false
      setLaterWindow(null)
    }
  }, [roomId, date, time, isNow, onError])

  return {
    selectedWindow: isNow ? currentWindow : laterWindow,
    plannedCount: isNow ? 0 : laterCount,
    selectedWindowLoading: !isNow && loading,
  }
}
