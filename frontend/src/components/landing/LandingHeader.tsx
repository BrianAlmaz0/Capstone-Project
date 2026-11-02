import { useEffect, useId, useState } from 'react'
import { Link } from 'react-router-dom'
import { landingDestinations } from './destinations'

function LandingHeader() {
  const [menuOpen, setMenuOpen] = useState(false)
  const navId = useId()

  useEffect(() => {
    if (!menuOpen) return

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setMenuOpen(false)
    }

    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [menuOpen])

  function closeMenu() {
    setMenuOpen(false)
  }

  return (
    <header className="landing-header">
      <a className="skip-link" href="#landing-content">Skip to main content</a>
      <div className="landing-wrap landing-header__inner">
        <a className="landing-brand" href="#top" onClick={closeMenu}>
          <span className="service-wordmark"><strong>Hunter College</strong><span>Study Space Finder</span></span>
        </a>

        <button
          className="landing-header__toggle"
          type="button"
          aria-expanded={menuOpen}
          aria-controls={navId}
          onClick={() => setMenuOpen((open) => !open)}
        >
          {menuOpen ? 'Close' : 'Menu'}
        </button>

        <nav
          className={`landing-nav${menuOpen ? ' is-open' : ''}`}
          id={navId}
          aria-label="Landing page"
        >
          <ul className="landing-nav__list">
            <li>
              <a href="#how-it-works" onClick={closeMenu}>
                How It Works
              </a>
            </li>
            <li>
              <a href="#features" onClick={closeMenu}>
                Features
              </a>
            </li>
            <li>
              <Link to={landingDestinations.login} onClick={closeMenu}>
                Log In
              </Link>
            </li>
            <li>
              <Link
                className="landing-button landing-button--primary landing-button--compact"
                to={landingDestinations.signUp}
                onClick={closeMenu}
              >
                Get Started
              </Link>
            </li>
          </ul>
        </nav>
      </div>
    </header>
  )
}

export default LandingHeader
