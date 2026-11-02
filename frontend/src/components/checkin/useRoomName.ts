import { useEffect, useState } from 'react'
import { getRoom } from '../../api/rooms'

// The room's display name, or '' while it loads or if it can't be found.
export function useRoomName(roomId: string | undefined): string {
  const [roomName, setRoomName] = useState('')

  useEffect(() => {
    if (!roomId) return
    let live = true
    getRoom(roomId)
      .then((room) => {
        if (live && typeof room.room === 'string') setRoomName(room.room)
      })
      .catch(() => {})
    return () => {
      live = false
      setRoomName('')
    }
  }, [roomId])

  return roomName
}
