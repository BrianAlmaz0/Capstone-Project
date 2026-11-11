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

function App() {
  return (
    <CheckinsProvider><Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/signup" element={<SignUpPage />} />
      <Route path="/verify-email" element={<VerifyEmailPage />} />
      <Route path="/spaces" element={<SpacesPage />} />
      <Route path="/spaces/rooms/:roomId" element={<RoomDetailsPage />} />
      <Route path="/favorites" element={<FavoritesPage />} />
    </Routes></CheckinsProvider>
  )
}

export default App
