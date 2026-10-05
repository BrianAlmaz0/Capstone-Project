import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import AuthLayout from '../components/AuthLayout'

type LoginErrors = {
  email?: string
  password?: string
}

function validateLogin(email: string, password: string): LoginErrors {
  const errors: LoginErrors = {}
  const normalizedEmail = email.trim()

  if (!normalizedEmail) {
    errors.email = 'Enter your email address.'
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    errors.email = 'Enter an email address in a valid format.'
  }

  if (!password) {
    errors.password = 'Enter your password.'
  }

  return errors
}

function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [isPasswordVisible, setIsPasswordVisible] = useState(false)
  const [errors, setErrors] = useState<LoginErrors>({})
  const [statusMessage, setStatusMessage] = useState('')

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const validationErrors = validateLogin(email, password)
    setErrors(validationErrors)
    setStatusMessage('')

    if (Object.keys(validationErrors).length > 0) {
      return
    }

    setStatusMessage(
      'Development only: authentication is not connected. No login request was sent.',
    )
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
                setStatusMessage('')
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
                  setStatusMessage('')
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
          </div>

          <button className="auth-form__submit" type="submit">
            Log In
          </button>

          {statusMessage && (
            <p className="auth-form__status" role="status" aria-live="polite">
              {statusMessage}
            </p>
          )}
        </form>

        <p className="auth-form__signup">
          Don&apos;t have an account?
          <Link className="auth-form__link" to="/signup">
            Sign up
          </Link>
        </p>
      </div>
    </AuthLayout>
  )
}

export default LoginPage