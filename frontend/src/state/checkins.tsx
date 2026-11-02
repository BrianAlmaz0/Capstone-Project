import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useCallback,
  useRef,
  type ReactNode,
} from 'react'
import { useAuth } from './auth'
import { useLocation } from 'react-router-dom'
import {
  getCheckinCounts,
  getMyCheckin,
  leaveCheckin,
  saveCheckin,
  type Stay,
} from '../api/checkins'

type State = {
  counts: Record<string, number> | null
  mine: Stay | null
  refresh: () => Promise<void>
  save: (roomId: string, minutes: number) => Promise<void>
  leave: () => Promise<void>
}
const Context = createContext<State | null>(null)
// Replies from refreshes started before this call are dropped when they arrive.
function ignorePendingRefreshes(generation: { current: number }) {
  generation.current++
}
function stillActive(stay: Stay | null): Stay | null {
  return stay && Date.parse(stay.endsAt) > Date.now() ? stay : null
}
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
      const [totals, active] = await Promise.all([
        getCheckinCounts(),
        userId && token ? getMyCheckin(token) : null,
      ])
      if (version !== generation.current) return
      setCounts(totals)
      setMine(stillActive(active))
    } catch {
      if (version === generation.current) setCounts(null)
    }
  }, [userId, token, enabled])
  useEffect(() => {
    if (!enabled) return
    void refresh()
    const timer = setInterval(() => { void refresh() }, 15000)
    return () => {
      clearInterval(timer)
      ignorePendingRefreshes(generation)
      setMine(null)
    }
  }, [refresh, enabled])
  // Throw instead of returning quietly, so the dialog shows the problem instead of closing as if
  // the check-in had been saved
  const requireToken = useCallback(() => {
    if (!token) throw new Error('Please log in again to continue.')
    return token
  }, [token])
  const save = useCallback(async (roomId: string, durationMinutes: number) => {
    await saveCheckin(requireToken(), roomId, durationMinutes)
    await refresh()
  }, [requireToken, refresh])
  const leave = useCallback(async () => {
    await leaveCheckin(requireToken())
    await refresh()
  }, [requireToken, refresh])
  // An expired stay is dropped when it arrives (stillActive), and this timer drops it when it
  // ends between refreshes, so the context never reports a stay that is over
  useEffect(() => {
    if (!mine) return
    const timer = setTimeout(() => setMine(null), Date.parse(mine.endsAt) - Date.now())
    return () => clearTimeout(timer)
  }, [mine])
  const value = useMemo(
    () => ({ counts, mine, refresh, save, leave }),
    [counts, mine, refresh, save, leave],
  )
  return <Context.Provider value={value}>{children}</Context.Provider>
}
export const useCheckins = () => useContext(Context)
export function CheckinCount({ roomId }: { roomId: string }) {
  const state = useCheckins()
  if (!state?.counts) return <p className="checkin-count">Check-in count unavailable</p>
  const count = state.counts[roomId] || 0
  const mine = state.mine?.roomId === roomId
  const others = Math.max(0, count - (mine ? 1 : 0))
  return <p className="checkin-count">{countText(count, others, mine)}</p>
}

function countText(count: number, others: number, mine: boolean): string {
  if (mine) {
    if (!others) return 'Only you are checked in'
    return `You + ${others} other ${others === 1 ? 'student' : 'students'} checked in`
  }
  if (!count) return 'No students checked in yet'
  return `${count} ${count === 1 ? 'student' : 'students'} checked in`
}
