import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import '../styles/auth.css'

type AuthLayoutProps = {
  children: ReactNode
}

function AuthLayout({ children }: AuthLayoutProps) {
  return (
    <main className="auth-layout">
      <section className="auth-brand" aria-labelledby="auth-brand-title">
        <div className="auth-brand__content">
          <Link className="service-wordmark" to="/"><strong>Hunter College</strong><span>Study Space Finder</span></Link>
          <h1 id="auth-brand-title">Hunter Study Space Finder</h1>
          <p className="auth-brand__welcome">
            Find a room. Save your spaces. Stay connected to campus.
          </p>
        </div>
      </section>

      <section className="auth-content" aria-label="Account access">
        <div className="auth-content__inner">{children}<p className="auth-disclaimer">Independent student capstone project.<br />Not an official Hunter College service.</p></div>
      </section>
    </main>
  )
}

export default AuthLayout
