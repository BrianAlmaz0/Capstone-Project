import { Link } from 'react-router-dom'
import { useAuth } from '../../state/auth'
import { landingDestinations } from './destinations'

const sampleRooms = [
  { name: 'N-201', status: 'Available' },
  { name: 'N-205', status: 'Available' },
] as const

function HeroSection() {
  const { user } = useAuth()
  const findSpaceDestination = user ? landingDestinations.search : landingDestinations.login

  return (
    <section className="landing-hero" aria-labelledby="landing-hero-title">
      <div className="landing-wrap landing-hero__grid">
        <div className="landing-hero__copy">
          <p className="landing-eyebrow">Hunter College</p>
          <h1 id="landing-hero-title">Your Next Study Space Is Just a Search Away.</h1>
          <p className="landing-hero__lede">
            Stop wandering between classrooms looking for a place to study. Hunter Study
            Space Finder helps you discover available spaces across campus, all in one
            place.
          </p>
          <div className="landing-hero__actions">
            <Link className="landing-button landing-button--primary" to={findSpaceDestination}>
              Find Your Space
            </Link>
            <a className="landing-button landing-button--secondary" href="#how-it-works">
              How It Works
            </a>
          </div>
        </div>

        <figure className="landing-preview">
          <figcaption className="landing-preview__caption">
            Illustrative preview. These rooms are examples, not a live search.
          </figcaption>
          <div className="landing-preview__window">
            <p className="landing-preview__title">Find an Available Space</p>
            <div className="landing-preview__fields">
              <div className="landing-preview__field">
                <span className="landing-preview__label">Building</span>
                <span className="landing-preview__value">North Building</span>
              </div>
              <div className="landing-preview__field">
                <span className="landing-preview__label">Time</span>
                <span className="landing-preview__value">2:30 PM</span>
              </div>
            </div>
            <p className="landing-preview__results-label">Sample results</p>
            <ul className="landing-preview__results">
              {sampleRooms.map((room) => (
                <li key={room.name}>
                  <span className="landing-preview__room">{room.name}</span>
                  <span className="landing-preview__badge">{room.status}</span>
                </li>
              ))}
            </ul>
          </div>
        </figure>
      </div>
    </section>
  )
}

export default HeroSection
