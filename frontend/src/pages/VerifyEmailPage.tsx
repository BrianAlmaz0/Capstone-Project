import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { resendCode, verifyEmail } from '../api/auth'
import { ApiError } from '../api/request'
import AuthLayout from '../components/AuthLayout'
import PasswordFields from '../components/PasswordFields'
import { useAuth } from '../state/auth'
import {
  validatePasswordFields,
  validateVerificationCode,
  type PasswordErrors,
} from '../utils/validation'

// What the sign-up and login pages pass along when they send the student here
type VerificationNavigationState = {
  email?: unknown
  // The backend just emailed a code (sign-up), so a new one can't be requested yet
  codeJustRequested?: unknown
  // The account was created but the email failed to send
  emailSent?: unknown
}

// Matches the backend, which allows one new code per minute
const RESEND_COOLDOWN_SECONDS = 60
const EMAIL_STORAGE_KEY = 'verify_email'

// The email is also kept in sessionStorage, so refreshing this page doesn't lose it
function readSavedEmail(): string | null {
  try {
    return sessionStorage.getItem(EMAIL_STORAGE_KEY)
  } catch {
    return null
  }
}

function saveEmail(email: string | null) {
  try {
    if (email) sessionStorage.setItem(EMAIL_STORAGE_KEY, email)
    else sessionStorage.removeItem(EMAIL_STORAGE_KEY)
  } catch {
    // Not saved: a refresh will ask the student to start again
  }
}

// /verify-email and /resend-code send alreadyVerified when the account needs no code
function isAlreadyVerified(error: unknown): boolean {
  return error instanceof ApiError && error.body.alreadyVerified === true
}

function VerifyEmailPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const { signIn, pendingPassword, token } = useAuth()
  const navigationState = location.state as VerificationNavigationState | null
  const stateEmail =
    typeof navigationState?.email === 'string' && navigationState.email.trim()
      ? navigationState.email.trim()
      : null
  const email = stateEmail ?? readSavedEmail()
  // The password typed on the sign-up or login page. Without it (after a refresh, or from the
  // "verify your email" link) the student chooses one here.
  const knownPassword =
    email !== null && pendingPassword?.email === email ? pendingPassword.password : null
  const codeJustRequested = navigationState?.codeJustRequested === true
  const [verificationCode, setVerificationCode] = useState('')
  const [codeError, setCodeError] = useState<string>()
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordErrors, setPasswordErrors] = useState<PasswordErrors>({})
  const [verificationFeedback, setVerificationFeedback] = useState('')
  const [isVerifying, setIsVerifying] = useState(false)
  const [resendFeedback, setResendFeedback] = useState(
    navigationState?.emailSent === false
      ? "Your account was created, but we couldn't send the email. Use Resend code to try again."
      : '',
  )
  const [resendFailed, setResendFailed] = useState(navigationState?.emailSent === false)
  const [isResending, setIsResending] = useState(false)
  // The backend said this email is already verified, so there is nothing to do here but log in
  const [alreadyVerified, setAlreadyVerified] = useState(false)
  const [cooldownSeconds, setCooldownSeconds] = useState(
    codeJustRequested && navigationState?.emailSent !== false ? RESEND_COOLDOWN_SECONDS : 0,
  )

  useEffect(() => {
    if (stateEmail) saveEmail(stateEmail)
  }, [stateEmail])

  useEffect(() => {
    if (cooldownSeconds === 0) {
      return
    }

    const timeoutId = window.setTimeout(() => {
      setCooldownSeconds((secondsRemaining) => Math.max(0, secondsRemaining - 1))
    }, 1000)

    return () => window.clearTimeout(timeoutId)
  }, [cooldownSeconds])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const validationError = validateVerificationCode(verificationCode)
    const passwordFieldErrors =
      knownPassword === null ? validatePasswordFields(password, confirmPassword) : {}
    setCodeError(validationError)
    setPasswordErrors(passwordFieldErrors)
    setVerificationFeedback('')

    if (validationError || Object.keys(passwordFieldErrors).length > 0 || !email) {
      return
    }

    setIsVerifying(true)
    try {
      const { user, token } = await verifyEmail({
        email,
        code: verificationCode,
        password: knownPassword ?? password,
      })
      saveEmail(null)
      signIn(user, token)
      navigate('/spaces', { replace: true })
    } catch (error) {
      if (isAlreadyVerified(error)) {
        showAlreadyVerified()
        return
      }
      setVerificationFeedback(
        error instanceof ApiError ? error.message : 'Something went wrong. Try again.',
      )
      setIsVerifying(false)
    }
  }

  async function handleResend() {
    if (!email || cooldownSeconds > 0 || isResending) {
      return
    }

    setIsResending(true)
    setResendFeedback('')
    try {
      const reply = await resendCode({ email })
      setResendFailed(false)
      setResendFeedback(reply.message)
      setCooldownSeconds(RESEND_COOLDOWN_SECONDS)
    } catch (error) {
      if (isAlreadyVerified(error)) {
        showAlreadyVerified()
        return
      }
      setResendFailed(true)
      setResendFeedback(
        error instanceof ApiError ? error.message : 'Something went wrong. Try again.',
      )
    } finally {
      setIsResending(false)
    }
  }

  function showAlreadyVerified() {
    saveEmail(null)
    setIsVerifying(false)
    setAlreadyVerified(true)
  }

  // A logged-in student is already verified: login requires it
  if (token) {
    return <Navigate to="/spaces" replace />
  }

  if (alreadyVerified) {
    return (
      <AuthLayout>
        <div className="auth-form">
          <h2 className="auth-form__heading">Already verified</h2>
          <p className="auth-form__status" role="status">
            {email ? <strong className="verification-email">{email}</strong> : 'This email'} is
            already verified. You don&apos;t need a code.
          </p>
          <p className="auth-form__account-navigation">
            <Link className="auth-form__link" to="/login">
              Log in
            </Link>
          </p>
        </div>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout>
      <div className="auth-form">
        <h2 className="auth-form__heading">Verify your email</h2>
        {email ? (
          <p className="auth-form__intro">
            {codeJustRequested
              ? 'We sent a six-digit code to '
              : 'Enter the six-digit code we sent to '}
            <strong className="verification-email">{email}</strong>. It expires after 5
            minutes. Check your Junk folder if you don&apos;t see it.
          </p>
        ) : (
          <p className="auth-form__status" role="status">
            We don&apos;t know which email to verify. Go back to Sign Up or Log In and
            start from there.
          </p>
        )}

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

          {email && knownPassword === null && (
            <>
              <p className="auth-field__hint">
                Choose the password you&apos;ll log in with. You can reuse the one you signed up
                with.
              </p>
              <PasswordFields
                idPrefix="verify"
                password={password}
                confirmPassword={confirmPassword}
                errors={passwordErrors}
                onPasswordChange={(value) => {
                  setPassword(value)
                  setPasswordErrors((currentErrors) => ({
                    ...currentErrors,
                    password: undefined,
                    ...(confirmPassword && { confirmPassword: undefined }),
                  }))
                  setVerificationFeedback('')
                }}
                onConfirmPasswordChange={(value) => {
                  setConfirmPassword(value)
                  setPasswordErrors((currentErrors) => ({ ...currentErrors, confirmPassword: undefined }))
                  setVerificationFeedback('')
                }}
              />
            </>
          )}

          <button className="auth-form__submit" type="submit" disabled={!email || isVerifying}>
            {isVerifying ? 'Verifying…' : 'Verify Email'}
          </button>

          {verificationFeedback && (
            <p className="auth-form__status" role="alert">
              {verificationFeedback}
            </p>
          )}
        </form>

        <div className="auth-resend">
          <p className="auth-resend__prompt">Need another code?</p>
          <button
            className="auth-form__secondary"
            type="button"
            disabled={!email || cooldownSeconds > 0 || isResending}
            aria-describedby="resend-code-hint"
            onClick={handleResend}
          >
            {cooldownSeconds > 0
              ? `Resend code in ${cooldownSeconds}s`
              : 'Resend code'}
          </button>
          <p className="auth-field__hint" id="resend-code-hint">
            {!email
              ? 'An email address is needed before a code can be sent.'
              : 'A new code replaces the old one. You can ask for one code per minute.'}
          </p>
          {resendFeedback && (
            <p
              className="auth-form__status"
              role={resendFailed ? 'alert' : 'status'}
              aria-live={resendFailed ? undefined : 'polite'}
            >
              {resendFeedback}
            </p>
          )}
        </div>

        <p className="auth-form__account-navigation">
          Need to use a different email?
          <Link className="auth-form__link" to="/signup" onClick={() => saveEmail(null)}>
            Back to Sign Up
          </Link>
        </p>
      </div>
    </AuthLayout>
  )
}

export default VerifyEmailPage