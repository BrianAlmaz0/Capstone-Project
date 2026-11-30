import { useEffect, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { forgotPassword, resetPassword } from '../api/auth'
import { ApiError } from '../api/request'
import AuthLayout from '../components/AuthLayout'
import PasswordFields from '../components/PasswordFields'
import { useAuth } from '../state/auth'
import {
  normalizeEmail,
  validateEmailFormat,
  validatePasswordFields,
  validateVerificationCode,
  type PasswordErrors,
} from '../utils/validation'

// Matches the backend, which allows one new code per minute
const RESEND_COOLDOWN_SECONDS = 60

function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : 'Something went wrong. Try again.'
}

// Two steps on one page: ask for the email and send a code, then take the code and a new password.
function ForgotPasswordPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const { signIn } = useAuth()
  // The login page passes along whatever was typed in its email field
  const typedEmail = (location.state as { email?: unknown } | null)?.email
  const [email, setEmail] = useState(typeof typedEmail === 'string' ? typedEmail : '')
  const [emailError, setEmailError] = useState<string>()
  // Set once a code has been requested: the normalized email it was sent to
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [codeError, setCodeError] = useState<string>()
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordErrors, setPasswordErrors] = useState<PasswordErrors>({})
  const [feedback, setFeedback] = useState('')
  const [isError, setIsError] = useState(false)
  const [isBusy, setIsBusy] = useState(false)
  const [cooldownSeconds, setCooldownSeconds] = useState(0)

  useEffect(() => {
    if (cooldownSeconds === 0) return
    const timeoutId = window.setTimeout(() => {
      setCooldownSeconds((seconds) => Math.max(0, seconds - 1))
    }, 1000)
    return () => window.clearTimeout(timeoutId)
  }, [cooldownSeconds])

  function showFeedback(message: string, error: boolean) {
    setFeedback(message)
    setIsError(error)
  }

  async function sendCode(address: string) {
    setIsBusy(true)
    showFeedback('', false)
    try {
      const reply = await forgotPassword({ email: address })
      setSentTo(address)
      setCooldownSeconds(RESEND_COOLDOWN_SECONDS)
      showFeedback(reply.message, false)
    } catch (error) {
      showFeedback(errorMessage(error), true)
    } finally {
      setIsBusy(false)
    }
  }

  function handleRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const error = validateEmailFormat(email)
    setEmailError(error)
    if (!error) void sendCode(normalizeEmail(email))
  }

  async function handleReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const codeProblem = validateVerificationCode(code)
    const passwordProblems = validatePasswordFields(password, confirmPassword)
    setCodeError(codeProblem)
    setPasswordErrors(passwordProblems)
    showFeedback('', false)
    if (!sentTo || codeProblem || Object.keys(passwordProblems).length > 0) return

    setIsBusy(true)
    try {
      const { user, token } = await resetPassword({ email: sentTo, code, password })
      signIn(user, token)
      navigate('/spaces', { replace: true })
    } catch (error) {
      showFeedback(errorMessage(error), true)
      setIsBusy(false)
    }
  }

  const status = feedback && (
    <p className="auth-form__status" role={isError ? 'alert' : 'status'}>
      {feedback}
    </p>
  )

  return (
    <AuthLayout>
      <div className="auth-form">
        <h2 className="auth-form__heading">Reset your password</h2>

        {sentTo === null ? (
          <>
            <p className="auth-form__intro">
              Enter your account&apos;s email. We&apos;ll send you a code to choose a new password.
            </p>
            <form noValidate onSubmit={handleRequest}>
              <div className="auth-field">
                <label htmlFor="forgot-email">Email</label>
                <input
                  id="forgot-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  required
                  aria-invalid={Boolean(emailError)}
                  aria-describedby={emailError ? 'forgot-email-error' : undefined}
                  onChange={(event) => {
                    setEmail(event.target.value)
                    setEmailError(undefined)
                  }}
                />
                {emailError && (
                  <p className="auth-field__error" id="forgot-email-error" role="alert">
                    {emailError}
                  </p>
                )}
              </div>
              <button className="auth-form__submit" type="submit" disabled={isBusy}>
                {isBusy ? 'Sending…' : 'Send code'}
              </button>
              {status}
            </form>
          </>
        ) : (
          <>
            <p className="auth-form__intro">
              Enter the six-digit code sent to{' '}
              <strong className="verification-email">{sentTo}</strong> and choose a new password.
              The code expires after 5 minutes. Check your Junk folder if you don&apos;t see it.
            </p>
            <form noValidate onSubmit={handleReset}>
              <div className="auth-field">
                <label htmlFor="reset-code">Reset code</label>
                <input
                  className="verification-code-input"
                  id="reset-code"
                  name="code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={code}
                  required
                  aria-invalid={Boolean(codeError)}
                  aria-describedby={codeError ? 'reset-code-error' : undefined}
                  onChange={(event) => {
                    setCode(event.target.value.replace(/\D/g, '').slice(0, 6))
                    setCodeError(undefined)
                  }}
                />
                {codeError && (
                  <p className="auth-field__error" id="reset-code-error" role="alert">
                    {codeError}
                  </p>
                )}
              </div>
              <PasswordFields
                idPrefix="reset"
                password={password}
                confirmPassword={confirmPassword}
                errors={passwordErrors}
                onPasswordChange={(value) => {
                  setPassword(value)
                  setPasswordErrors((current) => ({ ...current, password: undefined }))
                }}
                onConfirmPasswordChange={(value) => {
                  setConfirmPassword(value)
                  setPasswordErrors((current) => ({ ...current, confirmPassword: undefined }))
                }}
              />
              <button className="auth-form__submit" type="submit" disabled={isBusy}>
                {isBusy ? 'Saving…' : 'Set new password'}
              </button>
              {status}
            </form>
            <div className="auth-resend">
              <button
                className="auth-form__secondary"
                type="button"
                disabled={cooldownSeconds > 0 || isBusy}
                onClick={() => void sendCode(sentTo)}
              >
                {cooldownSeconds > 0 ? `Resend code in ${cooldownSeconds}s` : 'Resend code'}
              </button>
            </div>
          </>
        )}

        <p className="auth-form__account-navigation">
          Remembered it?
          <Link className="auth-form__link" to="/login">
            Back to Log In
          </Link>
        </p>
      </div>
    </AuthLayout>
  )
}

export default ForgotPasswordPage
