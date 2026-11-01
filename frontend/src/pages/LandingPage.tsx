import LandingFooter from '../components/landing/LandingFooter'
import LandingHeader from '../components/landing/LandingHeader'
import FeaturesSection from '../components/landing/FeaturesSection'
import HeroSection from '../components/landing/HeroSection'
import HowItWorks from '../components/landing/HowItWorks'
import '../styles/landing.css'

function LandingPage() {
  return (
    <div className="landing-page" id="top">
      <LandingHeader />
      <main id="landing-content" tabIndex={-1}>
        <HeroSection />
        <HowItWorks />
        <FeaturesSection />
      </main>
      <LandingFooter />
    </div>
  )
}

export default LandingPage
