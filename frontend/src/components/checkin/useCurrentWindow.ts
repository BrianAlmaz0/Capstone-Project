import { useEffect, useState } from 'react'
import { getCheckinWindow, type SessionWindow } from '../../api/checkins'

const REFRESH_MS = 15000

// The room's check-in window right now, refreshed so a class starting soon shows up.
export function useCurrentWindow(roomId: string): SessionWindow | null {
  const [currentWindow, setCurrentWindow] = useState<SessionWindow | null>(null)

  useEffect(() => {
    let live = true

    function load() {
      return getCheckinWindow(roomId)
        .then((data) => {
          if (live) setCurrentWindow(data)
        })
        .catch(() => {
          if (live) setCurrentWindow(null)
        })
    }

    void load()
    const timer = setInterval(() => {
      void load()
    }, REFRESH_MS)
    return () => {
      live = false
      clearInterval(timer)
      // Forget the previous room's window right away.
      setCurrentWindow(null)
    }
  }, [roomId])

  return currentWindow
}
