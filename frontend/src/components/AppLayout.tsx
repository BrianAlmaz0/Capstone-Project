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
      <header className="app-header">
        <div className="app-header__inner">
          <Link className="app-brand" to="/spaces">
            <span className="app-brand__mark" aria-hidden="true">H</span>
            <span className="app-brand__name">Hunter Study Space Finder</span>
          </Link>

          <nav className="app-navigation" aria-label="Main navigation">
            <NavLink
              className={({ isActive }) =>
                `app-navigation__link${isActive ? ' is-active' : ''}`
              }
              end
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

      <main className="app-main"><ActiveCheckin />{children}</main>
    </div>
  )
}

export default AppLayout
