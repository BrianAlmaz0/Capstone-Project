import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { signup } from '../api/auth'
import { ApiError } from '../api/request'
import AuthLayout from '../components/AuthLayout'
import PasswordFields from '../components/PasswordFields'
import { useAuth } from '../state/auth'
import { normalizeEmail, validateSignUp, type SignUpErrors } from '../utils/validation'

function SignUpPage() {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [errors, setErrors] = useState<SignUpErrors>({})
  const [formError, setFormError] = useState('')
  // Set when the email already has an account: 'verified' only offers logging in,
  // 'unverified' also offers finishing verification
  const [accountExists, setAccountExists] = useState<'verified' | 'unverified' | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const navigate = useNavigate()
  const { rememberPassword } = useAuth()

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const validationErrors = validateSignUp(name, email, password, confirmPassword)
    setErrors(validationErrors)
    setFormError('')
    setAccountExists(null)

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
      // The verify page sends it with the code, so the student doesn't type it twice
      rememberPassword(reply.email, password)
      navigate('/verify-email', {
        state: { email: reply.email, emailSent: reply.emailSent, codeJustRequested: true },
      })
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setAccountExists(error.body.alreadyVerified === true ? 'verified' : 'unverified')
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

          <PasswordFields
            idPrefix="signup"
            password={password}
            confirmPassword={confirmPassword}
            errors={errors}
            onPasswordChange={(value) => {
              setPassword(value)
              setErrors((currentErrors) => ({
                ...currentErrors,
                password: undefined,
                ...(confirmPassword && { confirmPassword: undefined }),
              }))
            }}
            onConfirmPasswordChange={(value) => {
              setConfirmPassword(value)
              setErrors((currentErrors) => ({ ...currentErrors, confirmPassword: undefined }))
            }}
          />

          <button className="auth-form__submit" type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Creating account…' : 'Create Account'}
          </button>

          {formError && (
            <p className="auth-form__status" role="alert">
              {formError}
              {accountExists === 'verified' && (
                <>
                  {' '}
                  <Link className="auth-form__link" to="/login">
                    Log in
                  </Link>
                  .
                </>
              )}
              {accountExists === 'unverified' && (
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