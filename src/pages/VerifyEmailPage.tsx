import { useEffect, useState, type FormEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import AuthLayout from '../components/AuthLayout'
import { validateVerificationCode } from '../utils/validation'

type VerificationNavigationState = {
  email?: unknown
}

const RESEND_COOLDOWN_SECONDS = 30

function VerifyEmailPage() {
  const location = useLocation()
  const navigationState = location.state as VerificationNavigationState | null
  const email =
    typeof navigationState?.email === 'string' && navigationState.email.trim()
      ? navigationState.email.trim()
      : null
  const [verificationCode, setVerificationCode] = useState('')
  const [codeError, setCodeError] = useState<string>()
  const [verificationFeedback, setVerificationFeedback] = useState('')
  const [resendFeedback, setResendFeedback] = useState('')
  const [cooldownSeconds, setCooldownSeconds] = useState(0)

  useEffect(() => {
    if (cooldownSeconds === 0) {
      return
    }

    const timeoutId = window.setTimeout(() => {
      setCooldownSeconds((secondsRemaining) => Math.max(0, secondsRemaining - 1))
    }, 1000)

    return () => window.clearTimeout(timeoutId)
  }, [cooldownSeconds])

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const validationError = validateVerificationCode(verificationCode)
    setCodeError(validationError)
    setVerificationFeedback('')

    if (validationError) {
      return
    }

    setVerificationFeedback(
      'Development only: the code format is valid. No verification request was sent; actual code verification is not connected yet.',
    )
  }

  function handleResend() {
    if (!email || cooldownSeconds > 0) {
      return
    }

    setCooldownSeconds(RESEND_COOLDOWN_SECONDS)
    setResendFeedback(
      'Development only: resend was activated, but no email request was sent because backend verification is not connected.',
    )
  }

  return (
    <AuthLayout>
      <div className="auth-form">
        <h2 className="auth-form__heading">Verify your email</h2>
        {email ? (
          <p className="auth-form__intro">
            This frontend-only flow has not created an account or sent an email. The
            intended verification address is{' '}
            <strong className="verification-email">{email}</strong>.
          </p>
        ) : (
          <p className="auth-form__status" role="status">
            No sign-up email is available in this navigation. Return to Sign Up to
            continue the frontend flow.
          </p>
        )}

        <p className="auth-form__intro">
          Enter the six-digit code here. Code verification is not connected yet.
        </p>

        <form noValidate onSubmit={handleSubmit}>
          <div className="auth-field">
            <label htmlFor="verification-code">Verification code</label>
            <input
              className="verification-code-input"
              id="verification-code"
              name="verificationCode"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              value={verificationCode}
              required
              aria-invalid={Boolean(codeError)}
              aria-describedby={
                codeError ? 'verification-code-hint verification-code-error' : 'verification-code-hint'
              }
              onChange={(event) => {
                const digitsOnly = event.target.value.replace(/\D/g, '').slice(0, 6)
                setVerificationCode(digitsOnly)
                setCodeError(undefined)
                setVerificationFeedback('')
              }}
            />
            <p className="auth-field__hint" id="verification-code-hint">
              Enter exactly six digits.
            </p>
            {codeError && (
              <p
                className="auth-field__error"
                id="verification-code-error"
                role="alert"
              >
                {codeError}
              </p>
            )}
          </div>

          <button className="auth-form__submit" type="submit">
            Verify Email
          </button>

          {verificationFeedback && (
            <p className="auth-form__status" role="status" aria-live="polite">
              {verificationFeedback}
            </p>
          )}
        </form>

        <div className="auth-resend">
          <p className="auth-resend__prompt">Need another code?</p>
          <button
            className="auth-form__secondary"
            type="button"
            disabled={!email || cooldownSeconds > 0}
            aria-describedby="resend-code-hint"
            onClick={handleResend}
          >
            {cooldownSeconds > 0
              ? `Resend code in ${cooldownSeconds}s`
              : 'Resend code'}
          </button>
          <p className="auth-field__hint" id="resend-code-hint">
            {!email
              ? 'A sign-up email is needed before a resend can be requested.'
              : 'This frontend cooldown is for demonstration only; no email request will be sent.'}
          </p>
          {resendFeedback && (
            <p className="auth-form__status" role="status" aria-live="polite">
              {resendFeedback}
            </p>
          )}
        </div>

        <p className="auth-form__account-navigation">
          Need to use a different email?
          <Link className="auth-form__link" to="/signup">
            Back to Sign Up
          </Link>
        </p>
      </div>
    </AuthLayout>
  )
}

export default VerifyEmailPage