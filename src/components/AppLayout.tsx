import type { ReactNode } from 'react'
import { Link, NavLink } from 'react-router-dom'
import '../styles/app.css'

type AppLayoutProps = {
  children: ReactNode
}

function AppLayout({ children }: AppLayoutProps) {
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
            <NavLink
              className={({ isActive }) =>
                `app-navigation__link${isActive ? ' is-active' : ''}`
              }
              to="/login"
            >
              Log in
            </NavLink>
          </nav>
        </div>
      </header>

      <main className="app-main">{children}</main>
    </div>
  )
}

export default AppLayout