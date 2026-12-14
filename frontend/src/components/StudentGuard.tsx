import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../state/auth'

export default function StudentGuard() {
  const { user, isRestoring } = useAuth()
  const location = useLocation()

  if (isRestoring) return <p role="status">Checking account access…</p>
  if (!user) return <Navigate to="/login" state={{ from: location.pathname }} replace />

  return <Outlet />
}
