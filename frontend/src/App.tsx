import { Route, Routes } from 'react-router-dom'
import { CheckinsProvider } from './state/checkins'
import FavoritesPage from './pages/FavoritesPage'
import LandingPage from './pages/LandingPage'
import ForgotPasswordPage from './pages/ForgotPasswordPage'
import LoginPage from './pages/LoginPage'
import RoomDetailsPage from './pages/RoomDetailsPage'
import SignUpPage from './pages/SignUpPage'
import SpacesPage from './pages/SpacesPage'
import VerifyEmailPage from './pages/VerifyEmailPage'
import AdminGuard from './admin/AdminGuard'
import AdminLayout from './admin/AdminLayout'
import AdminDashboardPage from './admin/AdminDashboardPage'
import AdminReportsPage from './admin/AdminReportsPage'
import AdminUsersPage from './admin/AdminUsersPage'
import AdminAnalyticsPage from './admin/AdminAnalyticsPage'
import AdminDataPage from './admin/AdminDataPage'
import AdminAuditLogPage from './admin/AdminAuditLogPage'
import StudentGuard from './components/StudentGuard'

function App() {
  return (
    <CheckinsProvider><Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/signup" element={<SignUpPage />} />
      <Route path="/verify-email" element={<VerifyEmailPage />} />
      <Route element={<StudentGuard />}>
        <Route path="/spaces" element={<SpacesPage />} />
        <Route path="/spaces/rooms/:roomId" element={<RoomDetailsPage />} />
        <Route path="/favorites" element={<FavoritesPage />} />
      </Route>
      <Route element={<AdminGuard />}>
        <Route element={<AdminLayout />}>
          <Route path="/admin" element={<AdminDashboardPage />} />
          <Route path="/admin/reports" element={<AdminReportsPage />} />
          <Route path="/admin/users" element={<AdminUsersPage />} />
          <Route path="/admin/analytics" element={<AdminAnalyticsPage />} />
          <Route path="/admin/data" element={<AdminDataPage />} />
          <Route path="/admin/audit-log" element={<AdminAuditLogPage />} />
        </Route>
      </Route>
    </Routes></CheckinsProvider>
  )
}

export default App
