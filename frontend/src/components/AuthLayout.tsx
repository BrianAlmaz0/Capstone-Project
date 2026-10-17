import type { ReactNode } from 'react'
import '../styles/auth.css'

type AuthLayoutProps = {
  children: ReactNode
}

function AuthLayout({ children }: AuthLayoutProps) {
  return (
    <main className="auth-layout">
      <section className="auth-brand" aria-labelledby="auth-brand-title">
        <div className="auth-brand__content">
          <p className="auth-brand__eyebrow">Hunter College · New York City</p>
          <h1 id="auth-brand-title">Hunter Study Space Finder</h1>
          <p className="auth-brand__welcome">
            A welcoming place to begin your next study session.
          </p>
        </div>
        <div className="auth-brand__pattern" aria-hidden="true" />
      </section>

      <section className="auth-content" aria-label="Account access">
        <div className="auth-content__inner">{children}</div>
      </section>
    </main>
  )
}

export default AuthLayout