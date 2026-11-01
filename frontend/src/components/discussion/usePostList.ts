import { useCallback, useEffect, useRef, useState } from 'react'
import { listPosts, type Results } from '../../api/discussions'
import { useAuth } from '../../state/auth'
import { withPageAppended } from '../../utils/discussionPosts'

const EMPTY_RESULTS: Results = {
  items: [],
  hasMore: false,
  isModerator: false,
  reportingEnabled: false,
}

// Replies to loads started before this call are dropped when they arrive.
function ignorePendingLoads(requestId: { current: number }) {
  requestId.current++
}

type User =ReturnType<typeof useAuth>['user']

// The room's posts for the chosen sort and period, plus loading and error state.
export function usePostList(roomId: string, user: User, token: string | null) {
  const requestId = useRef(0)
  const [sort, setSort] = useState('recent')
  const [period, setPeriod] = useState('today')
  const [result, setResult] = useState<Results>(EMPTY_RESULTS)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async (offset = 0) => {
    // Only the newest request may update the screen.
    const current = ++requestId.current
    setLoading(true)
    setError('')
    try {
      const data = await listPosts(roomId, { sort, period, offset }, user ? token : null)
      if (!Array.isArray(data.items)) {
        throw new Error('Room updates returned an unexpected response. Please retry.')
      }
      if (current === requestId.current) {
        setResult((previous) => (offset ? withPageAppended(previous, data) : data))
      }
    } catch (e) {
      if (current === requestId.current) {
        setError(e instanceof Error ? e.message : 'Could not load updates.')
      }
    } finally {
      if (current === requestId.current) setLoading(false)
    }
  }, [roomId, sort, period, user, token])

  useEffect(() => {
    void load()
    return () => {
      ignorePendingLoads(requestId)
      setResult(EMPTY_RESULTS)
    }
  }, [load])

  return { sort, setSort, period, setPeriod, result, setResult, loading, error, setError, load }
}
