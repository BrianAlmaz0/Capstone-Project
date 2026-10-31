import { createContext, useContext, useEffect, useState, useCallback, useRef, type ReactNode } from 'react'
import { useAuth } from './auth'
import { useLocation } from 'react-router-dom'

type Stay = { roomId: string; startedAt: string; endsAt: string }
export async function checkinRequest(path: string, token?: string | null, method = 'GET', body?: unknown) {
  const response = await fetch(`/api/checkins${path}`, {
    method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  if (response.status === 204) return null
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || 'Could not update check-in.')
  return data
}
type State = { counts: Record<string, number> | null; mine: Stay | null; refresh: () => Promise<void>; save: (roomId: string, minutes: number) => Promise<void>; leave: () => Promise<void> }
const Context = createContext<State | null>(null)
export function CheckinsProvider({ children }: { children: ReactNode }) {
  const { user, token } = useAuth()
  const userId = user?._id
  const { pathname } = useLocation()
  const enabled = pathname.startsWith('/spaces') || pathname === '/favorites'
  const [counts, setCounts] = useState<Record<string, number> | null>(null)
  const [mine, setMine] = useState<Stay | null>(null)
  const generation = useRef(0)
  const refresh = useCallback(async () => {
    if (!enabled) return
    const version = ++generation.current
    try {
      const [totals, active] = await Promise.all([checkinRequest('/counts'), userId ? checkinRequest('/mine', token) : null])
      if (version === generation.current) { setCounts(totals); setMine(active) }
    } catch { if (version === generation.current) setCounts(null) }
  }, [userId, token, enabled])
  useEffect(() => {
    setMine(null)
    if (!enabled) return
    void refresh()
    const timer = setInterval(() => { void refresh() }, 15000)
    return () => { clearInterval(timer); generation.current++ }
  }, [refresh, enabled])
  const active = mine && Date.parse(mine.endsAt) > Date.now() ? mine : null
  return <Context.Provider value={{ counts, mine: active, refresh,
    save: async (roomId, durationMinutes) => { await checkinRequest('/mine', token, 'PUT', { roomId, durationMinutes }); await refresh() },
    leave: async () => { await checkinRequest('/mine', token, 'DELETE'); await refresh() },
  }}>{children}</Context.Provider>
}
export const useCheckins = () => useContext(Context)
export function CheckinCount({ roomId }: { roomId: string }) {
  const state = useCheckins()
  if (!state?.counts) return <p className="checkin-count">Check-in count unavailable</p>
  const count = state.counts[roomId] || 0
  const mine = state.mine?.roomId === roomId
  const others = Math.max(0, count - (mine ? 1 : 0))
  return <p className="checkin-count">{mine ? (others ? `You + ${others} other ${others === 1 ? 'student' : 'students'} checked in` : 'Only you are checked in') : (count ? `${count} ${count === 1 ? 'student' : 'students'} checked in` : 'No students checked in yet')}</p>
}
