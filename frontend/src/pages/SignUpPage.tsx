import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ApiError, signup } from '../api/auth'
import AuthLayout from '../components/AuthLayout'
import {
  normalizeEmail,
  SIGN_UP_PASSWORD_REQUIREMENTS,
  validateSignUp,
  type SignUpErrors,
} from '../utils/validation'

function SignUpPage() {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [isPasswordVisible, setIsPasswordVisible] = useState(false)
  const [isConfirmPasswordVisible, setIsConfirmPasswordVisible] = useState(false)
  const [errors, setErrors] = useState<SignUpErrors>({})
  const [formError, setFormError] = useState('')
  const [accountExists, setAccountExists] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const navigate = useNavigate()

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const validationErrors = validateSignUp(name, email, password, confirmPassword)
    setErrors(validationErrors)
    setFormError('')
    setAccountExists(false)

    if (Object.keys(validationErrors).length > 0) {
      return
    }

    setIsSubmitting(true)
    try {
      const reply = await signup({
        name: name.trim(),
        email: normalizeEmail(email),
        password,
      })
      navigate('/verify-email', {
        state: { email: reply.email, emailSent: reply.emailSent, codeJustRequested: true },
      })
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setAccountExists(true)
        setFormError('An account with this email already exists.')
      } else {
        setFormError(error instanceof ApiError ? error.message : 'Something went wrong. Try again.')
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <AuthLayout>
      <div className="auth-form">
        <h2 className="auth-form__heading">Create your account</h2>
        <p className="auth-form__intro">
          Sign up with your Hunter email. We&apos;ll send you a code to confirm it.
        </p>

        <form noValidate onSubmit={handleSubmit}>
          <div className="auth-field">
            <label htmlFor="signup-name">Name</label>
            <input
              id="signup-name"
              name="name"
              type="text"
              autoComplete="name"
              value={name}
              required
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? 'signup-name-error' : undefined}
              onChange={(event) => {
                setName(event.target.value)
                setErrors((currentErrors) => ({ ...currentErrors, name: undefined }))
              }}
            />
            {errors.name && (
              <p className="auth-field__error" id="signup-name-error" role="alert">
                {errors.name}
              </p>
            )}
          </div>

          <div className="auth-field">
            <label htmlFor="signup-email">Email</label>
            <input
              id="signup-email"
              name="email"
              type="email"
              autoComplete="email"
              value={email}
              required
              aria-invalid={Boolean(errors.email)}
              aria-describedby={errors.email ? 'signup-email-error' : undefined}
              onChange={(event) => {
                setEmail(event.target.value)
                setErrors((currentErrors) => ({ ...currentErrors, email: undefined }))
              }}
            />
            {errors.email && (
              <p className="auth-field__error" id="signup-email-error" role="alert">
                {errors.email}
              </p>
            )}
          </div>

          <div className="auth-field">
            <label htmlFor="signup-password">Password</label>
            <div className="auth-password">
              <input
                id="signup-password"
                name="password"
                type={isPasswordVisible ? 'text' : 'password'}
                autoComplete="new-password"
                value={password}
                required
                aria-invalid={Boolean(errors.password)}
                aria-describedby={
                  errors.password
                    ? 'signup-password-hint signup-password-error'
                    : 'signup-password-hint'
                }
                onChange={(event) => {
                  setPassword(event.target.value)
                  setErrors((currentErrors) => ({ ...currentErrors, password: undefined }))
                  if (confirmPassword) {
                    setErrors((currentErrors) => ({
                      ...currentErrors,
                      confirmPassword: undefined,
                    }))
                  }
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
            <ul className="auth-password-requirements" id="signup-password-hint">
              {SIGN_UP_PASSWORD_REQUIREMENTS.map((requirement) => (
                <li key={requirement}>{requirement}</li>
              ))}
            </ul>
            {errors.password && (
              <p className="auth-field__error" id="signup-password-error" role="alert">
                {errors.password}
              </p>
            )}
          </div>

          <div className="auth-field">
            <label htmlFor="signup-confirm-password">Confirm password</label>
            <div className="auth-password">
              <input
                id="signup-confirm-password"
                name="confirmPassword"
                type={isConfirmPasswordVisible ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmPassword}
                required
                aria-invalid={Boolean(errors.confirmPassword)}
                aria-describedby={
                  errors.confirmPassword ? 'signup-confirm-password-error' : undefined
                }
                onChange={(event) => {
                  setConfirmPassword(event.target.value)
                  setErrors((currentErrors) => ({
                    ...currentErrors,
                    confirmPassword: undefined,
                  }))
                }}
              />
              <button
                className="auth-password__toggle"
                type="button"
                aria-label={
                  isConfirmPasswordVisible
                    ? 'Hide confirmation password'
                    : 'Show confirmation password'
                }
                aria-pressed={isConfirmPasswordVisible}
                onClick={() => setIsConfirmPasswordVisible((isVisible) => !isVisible)}
              >
                {isConfirmPasswordVisible ? 'Hide' : 'Show'}
              </button>
            </div>
            {errors.confirmPassword && (
              <p
                className="auth-field__error"
                id="signup-confirm-password-error"
                role="alert"
              >
                {errors.confirmPassword}
              </p>
            )}
          </div>

          <button className="auth-form__submit" type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Creating account…' : 'Create Account'}
          </button>

          {formError && (
            <p className="auth-form__status" role="alert">
              {formError}
              {accountExists && (
                <>
                  {' '}
                  <Link className="auth-form__link" to="/login">
                    Log in
                  </Link>
                  {' or '}
                  <Link
                    className="auth-form__link"
                    to="/verify-email"
                    state={{ email: normalizeEmail(email) }}
                  >
                    verify your email
                  </Link>
                  .
                </>
              )}
            </p>
          )}
        </form>

        <p className="auth-form__account-navigation">
          Already have an account?
          <Link className="auth-form__link" to="/login">
            Log in
          </Link>
        </p>
      </div>
    </AuthLayout>
  )
}

export default SignUpPage