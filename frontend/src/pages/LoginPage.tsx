import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { login } from '../api/auth'
import { ApiError } from '../api/request'
import AuthLayout from '../components/AuthLayout'
import { useAuth } from '../state/auth'
import { normalizeEmail, validateLogin, type LoginErrors } from '../utils/validation'

function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [isPasswordVisible, setIsPasswordVisible] = useState(false)
  const [errors, setErrors] = useState<LoginErrors>({})
  const [formError, setFormError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const navigate = useNavigate()
  const { signIn, rememberPassword } = useAuth()

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const validationErrors = validateLogin(email, password)
    setErrors(validationErrors)
    setFormError('')

    if (Object.keys(validationErrors).length > 0) {
      return
    }

    setIsSubmitting(true)
    try {
      const { user, token } = await login({ email: normalizeEmail(email), password })
      signIn(user, token)
      navigate('/spaces', { replace: true })
    } catch (error) {
      if (error instanceof ApiError && error.status === 403 && error.body.needsVerification === true) {
        // The password was right but the email was never verified: finish verifying
        const unverifiedEmail =
          typeof error.body.email === 'string' ? error.body.email : normalizeEmail(email)
        // The backend just accepted this password, so the verify page can send it with the code
        rememberPassword(unverifiedEmail, password)
        navigate('/verify-email', { state: { email: unverifiedEmail } })
        return
      }
      setFormError(error instanceof ApiError ? error.message : 'Something went wrong. Try again.')
      setIsSubmitting(false)
    }
  }

  return (
    <AuthLayout>
      <div className="auth-form">
        <h2 className="auth-form__heading">Log in</h2>
        <p className="auth-form__intro">Enter your account details to continue.</p>

        <form noValidate onSubmit={handleSubmit}>
          <div className="auth-field">
            <label htmlFor="login-email">Email</label>
            <input
              id="login-email"
              name="email"
              type="email"
              autoComplete="email"
              value={email}
              required
              aria-invalid={Boolean(errors.email)}
              aria-describedby={errors.email ? 'login-email-error' : undefined}
              onChange={(event) => {
                setEmail(event.target.value)
                setErrors((currentErrors) => ({ ...currentErrors, email: undefined }))
                setFormError('')
              }}
            />
            {errors.email && (
              <p className="auth-field__error" id="login-email-error" role="alert">
                {errors.email}
              </p>
            )}
          </div>

          <div className="auth-field">
            <label htmlFor="login-password">Password</label>
            <div className="auth-password">
              <input
                id="login-password"
                name="password"
                type={isPasswordVisible ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                required
                aria-invalid={Boolean(errors.password)}
                aria-describedby={errors.password ? 'login-password-error' : undefined}
                onChange={(event) => {
                  setPassword(event.target.value)
                  setErrors((currentErrors) => ({ ...currentErrors, password: undefined }))
                  setFormError('')
                }}
              />
              <button
                className="auth-password__toggle"
                type="button"
                aria-label={isPasswordVisible ? 'Hide password' : 'Show password'}
                aria-pressed={isPasswordVisible}
                onClick={() => setIsPasswordVisible((isVisible) => !isVisible)}
              >
                {isPasswordVisible ? 'Hide' : 'Show'}
              </button>
            </div>
            {errors.password && (
              <p className="auth-field__error" id="login-password-error" role="alert">
                {errors.password}
              </p>
            )}
            <Link className="auth-form__link" to="/forgot-password" state={{ email }}>
              Forgot password?
            </Link>
          </div>

          <button className="auth-form__submit" type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Logging in…' : 'Log In'}
          </button>

          {formError && (
            <p className="auth-form__status" role="alert">
              {formError}
            </p>
          )}
        </form>

        <p className="auth-form__signup">
          Don&apos;t have an account?
          <Link className="auth-form__link" to="/signup">
            Sign up
          </Link>
        </p>
        <p className="auth-form__account-navigation">
          Looking for a study space?
          <Link className="auth-form__link" to="/spaces">
            Browse spaces
          </Link>
        </p>
      </div>
    </AuthLayout>
  )
}

export default LoginPage