import { useEffect, useState } from 'react'

// Whole seconds until endsAt, ticking once a second; 0 when there is no end time.
export function useSecondsLeft(endsAt: string | undefined): number {
  const [now, setNow] = useState(Date.now)

  useEffect(() => {
    setNow(Date.now())
    if (!endsAt) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [endsAt])

  return endsAt ? Math.max(0, Math.ceil((Date.parse(endsAt) - now) / 1000)) : 0
}
