import { Link } from 'react-router-dom'
import { landingDestinations } from './destinations'

function LandingFooter() {
  return (
    <footer className="landing-footer">
      <div className="landing-wrap landing-footer__grid">
        <div>
          <p className="landing-footer__name">Hunter Study Space Finder</p>
          <p className="landing-footer__description">
            Find available classrooms and study spaces across the Hunter campus.
          </p>
        </div>
        <nav aria-label="Footer">
          <ul className="landing-footer__links">
            <li>
              <a href="#how-it-works">How It Works</a>
            </li>
            <li>
              <a href="#features">Features</a>
            </li>
            <li>
              <Link to={landingDestinations.login}>Log In</Link>
            </li>
          </ul>
        </nav>
      </div>
      <div className="landing-wrap">
        <p className="landing-footer__disclaimer">
          An independent student capstone project developed for Hunter College.
        </p>
      </div>
    </footer>
  )
}

export default LandingFooter
