import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../state/auth'

export default function AdminGuard() {
  const { user, isRestoring } = useAuth()
  const location = useLocation()
  if (isRestoring) return <p role="status">Checking administrator access…</p>
  if (!user) return <Navigate to="/login" state={{ from: location.pathname }} replace />
  if (user.role !== 'admin') return <Navigate to="/spaces" replace />
  return <Outlet />
}
