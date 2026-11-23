import type { ReactNode } from 'react'
import { ActiveCheckin } from './RoomCheckin'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../state/auth'
import '../styles/app.css'

type AppLayoutProps = {
  children: ReactNode
}

function AppLayout({ children }: AppLayoutProps) {
  const { user, isRestoring, signOut } = useAuth()
  const navigate = useNavigate()

  function handleLogOut() {
    signOut()
    navigate('/login')
  }

  return (
    <div className="app-shell">
      <a className="skip-link" href="#app-content">Skip to main content</a>
      <header className="app-header">
        <div className="app-header__inner">
          <Link className="app-brand" to="/spaces">
            <span className="service-wordmark"><strong>Hunter College</strong><span>Study Space Finder</span></span>
          </Link>

          <nav className="app-navigation" aria-label="Main navigation">
            <NavLink
              className={({ isActive }) =>
                `app-navigation__link${isActive ? ' is-active' : ''}`
              }
              to="/spaces"
            >
              Find a Space
            </NavLink>
            <NavLink
              className={({ isActive }) =>
                `app-navigation__link${isActive ? ' is-active' : ''}`
              }
              to="/favorites"
            >
              Saved spaces
            </NavLink>
            {user?.role === 'admin' && <NavLink
              className={({ isActive }) =>
                `app-navigation__link${isActive ? ' is-active' : ''}`
              }
              to="/admin"
            >Administration</NavLink>}
            {/* Nothing is shown here while a saved login is being checked, so "Log in" doesn't flash */}
            {!isRestoring &&
              (user ? (
                <>
                  <span className="app-navigation__user">{user.name}</span>
                  <button className="app-navigation__button" type="button" onClick={handleLogOut}>
                    Log out
                  </button>
                </>
              ) : (
                <NavLink
                  className={({ isActive }) =>
                    `app-navigation__link${isActive ? ' is-active' : ''}`
                  }
                  to="/login"
                >
                  Log in
                </NavLink>
              ))}
          </nav>
        </div>
      </header>

      <main id="app-content" tabIndex={-1} className="app-main"><ActiveCheckin />{children}</main>
      <footer className="service-footer"></footer>
    </div>
  )
}

export default AppLayout
