import { useEffect, useState } from 'react'

export function useAdminLoad<T>(load: () => Promise<T>, dependencies: unknown[] = []) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    let active = true
    setLoading(true); setError('')
    load().then(value => active && setData(value)).catch(error => active && setError(error instanceof Error ? error.message : 'Could not load this page.')).finally(() => active && setLoading(false))
    return () => { active = false }
    // Callers pass the values that should trigger a reload; load itself is intentionally omitted.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, dependencies)
  return { data, setData, error, setError, loading }
}
