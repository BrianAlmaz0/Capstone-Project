import { Route, Routes } from 'react-router-dom'
import FavoritesPage from './pages/FavoritesPage'
import LandingPage from './pages/LandingPage'
import LoginPage from './pages/LoginPage'
import RoomDetailsPage from './pages/RoomDetailsPage'
import SignUpPage from './pages/SignUpPage'
import SpacesPage from './pages/SpacesPage'
import VerifyEmailPage from './pages/VerifyEmailPage'

function App() {
  return (
    <Routes>
      {/* Preview route for this branch. Reapply this one line on full_stack; do not replace that file. */}
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/signup" element={<SignUpPage />} />
      <Route path="/verify-email" element={<VerifyEmailPage />} />
      <Route path="/spaces" element={<SpacesPage />} />
      <Route path="/spaces/rooms/:roomId" element={<RoomDetailsPage />} />
      <Route path="/favorites" element={<FavoritesPage />} />
    </Routes>
  )
}

export default App