import { Link } from 'react-router-dom'
import { useAuth } from '../../state/auth'
import { landingDestinations } from './destinations'

function HeroSection() {
  const { user } = useAuth()
  const findSpaceDestination = user ? landingDestinations.search : landingDestinations.login

  return (
    <section className="landing-hero" aria-labelledby="landing-hero-title">
      <div className="landing-wrap landing-hero__grid">
        <div className="landing-hero__copy">
          <p className="landing-eyebrow">Space for your next chapter</p>
          <h1 id="landing-hero-title">A place to<br />focus.</h1>
          <p className="landing-hero__lede">
            Make the time between classes count. Find a classroom with room in its schedule, right here at Hunter.
          </p>
          <div className="landing-hero__actions">
            <Link className="landing-button landing-button--primary" to={findSpaceDestination}>
              Find a Study Space <span aria-hidden="true">→</span>
            </Link>
            <a className="landing-button landing-button--secondary" href="#how-it-works">
              How It Works
            </a>
          </div>
        </div>

        <figure className="landing-architecture">
          <div className="landing-architecture__drawing" aria-hidden="true">
            <svg viewBox="0 0 520 470" fill="none">
              <path d="M35 470V30L215 0V470M320 470V115L485 70V470" />
              {[60, 120, 180, 240, 300, 360, 420].map(y => <path key={y} d={`M35 ${y}L215 ${y - 30}M320 ${y + 110}L485 ${y + 65}`} />)}
              {[80, 125, 170].map(x => <path key={x} d={`M${x} 24V470M${x + 275} 110V470`} />)}
              <path className="landing-architecture__bridge" d="M215 220L320 197V255L215 278Z" />
              <path d="M215 240L320 217M215 258L320 235" />
            </svg>
          </div>
          <figcaption><span>Between classes.<br />Across campus.</span><small>Study Space Finder / Hunter College</small></figcaption>
        </figure>
      </div>
    </section>
  )
}

export default HeroSection
