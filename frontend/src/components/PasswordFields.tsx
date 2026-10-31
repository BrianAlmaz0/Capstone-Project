import { useState } from 'react'
import { SIGN_UP_PASSWORD_REQUIREMENTS, type PasswordErrors } from '../utils/validation'

type PasswordFieldsProps = {
  // Starts every element id, e.g. "signup" gives "signup-password" and "signup-confirm-password"
  idPrefix: string
  password: string
  confirmPassword: string
  errors: PasswordErrors
  onPasswordChange: (password: string) => void
  onConfirmPasswordChange: (confirmPassword: string) => void
}

// The "Password" and "Confirm password" fields, with the password rules under the first one.
// Used by the sign-up page, and by the verify page when it has to ask for the password.
function PasswordFields({
  idPrefix,
  password,
  confirmPassword,
  errors,
  onPasswordChange,
  onConfirmPasswordChange,
}: PasswordFieldsProps) {
  const [isPasswordVisible, setIsPasswordVisible] = useState(false)
  const [isConfirmPasswordVisible, setIsConfirmPasswordVisible] = useState(false)
  const passwordId = `${idPrefix}-password`
  const confirmPasswordId = `${idPrefix}-confirm-password`

  return (
    <>
      <div className="auth-field">
        <label htmlFor={passwordId}>Password</label>
        <div className="auth-password">
          <input
            id={passwordId}
            name="password"
            type={isPasswordVisible ? 'text' : 'password'}
            autoComplete="new-password"
            value={password}
            required
            aria-invalid={Boolean(errors.password)}
            aria-describedby={
              errors.password ? `${passwordId}-hint ${passwordId}-error` : `${passwordId}-hint`
            }
            onChange={(event) => onPasswordChange(event.target.value)}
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
        <ul className="auth-password-requirements" id={`${passwordId}-hint`}>
          {SIGN_UP_PASSWORD_REQUIREMENTS.map((requirement) => (
            <li key={requirement}>{requirement}</li>
          ))}
        </ul>
        {errors.password && (
          <p className="auth-field__error" id={`${passwordId}-error`} role="alert">
            {errors.password}
          </p>
        )}
      </div>

      <div className="auth-field">
        <label htmlFor={confirmPasswordId}>Confirm password</label>
        <div className="auth-password">
          <input
            id={confirmPasswordId}
            name="confirmPassword"
            type={isConfirmPasswordVisible ? 'text' : 'password'}
            autoComplete="new-password"
            value={confirmPassword}
            required
            aria-invalid={Boolean(errors.confirmPassword)}
            aria-describedby={errors.confirmPassword ? `${confirmPasswordId}-error` : undefined}
            onChange={(event) => onConfirmPasswordChange(event.target.value)}
          />
          <button
            className="auth-password__toggle"
            type="button"
            aria-label={
              isConfirmPasswordVisible ? 'Hide confirmation password' : 'Show confirmation password'
            }
            aria-pressed={isConfirmPasswordVisible}
            onClick={() => setIsConfirmPasswordVisible((isVisible) => !isVisible)}
          >
            {isConfirmPasswordVisible ? 'Hide' : 'Show'}
          </button>
        </div>
        {errors.confirmPassword && (
          <p className="auth-field__error" id={`${confirmPasswordId}-error`} role="alert">
            {errors.confirmPassword}
          </p>
        )}
      </div>
    </>
  )
}

export default PasswordFields
