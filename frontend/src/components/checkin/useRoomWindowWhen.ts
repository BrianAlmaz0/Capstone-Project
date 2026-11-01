import { useEffect, useState } from 'react'
import { getCheckinWindow, type SessionWindow } from '../../api/checkins'

// Loads the room's current window only while `enabled`, so a closed panel costs no request.
export function useRoomWindowWhen(
  roomId: string | undefined,
  enabled: boolean,
): SessionWindow | null {
  const [roomWindow, setRoomWindow] = useState<SessionWindow | null>(null)

  useEffect(() => {
    if (!enabled || !roomId) return
    let live = true
    getCheckinWindow(roomId)
      .then((data) => {
        if (live) setRoomWindow(data)
      })
      .catch(() => {})
    return () => {
      live = false
      setRoomWindow(null)
    }
  }, [enabled, roomId])

  return roomWindow
}
