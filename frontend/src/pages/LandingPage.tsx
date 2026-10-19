import LandingFooter from '../components/landing/LandingFooter'
import LandingHeader from '../components/landing/LandingHeader'
import FeaturesSection from '../components/landing/FeaturesSection'
import HeroSection from '../components/landing/HeroSection'
import HowItWorks from '../components/landing/HowItWorks'
import ProblemSection from '../components/landing/ProblemSection'
import '../styles/landing.css'

function LandingPage() {
  return (
    <div className="landing-page" id="top">
      <LandingHeader />
      <main id="landing-content">
        <HeroSection />
        <HowItWorks />
        <FeaturesSection />
        <ProblemSection />
      </main>
      <LandingFooter />
    </div>
  )
}

export default LandingPage
