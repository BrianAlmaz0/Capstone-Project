// Frontend UX checks only. The backend enforces the same rules (backend/routes/auth.js), so keep them in sync.
export const ALLOWED_SIGN_UP_EMAIL_DOMAINS: readonly string[] = [
  'hunter.cuny.edu',
  'myhunter.cuny.edu',
  'login.cuny.edu',
]

export const MAX_NAME_LENGTH = 100

export const SIGN_UP_PASSWORD_REQUIREMENTS = [
  'At least 8 characters',
  'At least one uppercase letter',
  'At least one lowercase letter',
  'At least one number',
]

export type PasswordErrors = {
  password?: string
  confirmPassword?: string
}

export type SignUpErrors = PasswordErrors & {
  name?: string
  email?: string
}

export type LoginErrors = {
  email?: string
  password?: string
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
// What may come before the @ when signing up. Commas, quotes and <> are refused because a mail
// program can read them as a second recipient (see backend/routes/auth.js)
const SIGN_UP_LOCAL_PART_PATTERN = /^[a-z0-9._%+-]+$/i

export function normalizeEmail(email: string): string {
  const trimmedEmail = email.trim()
  const separatorIndex = trimmedEmail.lastIndexOf('@')

  if (separatorIndex === -1) {
    return trimmedEmail
  }

  const localPart = trimmedEmail.slice(0, separatorIndex)
  const domain = trimmedEmail.slice(separatorIndex + 1).toLowerCase()

  return `${localPart}@${domain}`
}

export function validateEmailFormat(email: string): string | undefined {
  const normalizedEmail = normalizeEmail(email)

  if (!normalizedEmail) {
    return 'Enter your email address.'
  }

  if (!EMAIL_PATTERN.test(normalizedEmail)) {
    return 'Enter an email address in a valid format.'
  }

  return undefined
}

export function validateLogin(email: string, password: string): LoginErrors {
  const errors: LoginErrors = {}
  const emailError = validateEmailFormat(email)

  if (emailError) {
    errors.email = emailError
  }

  if (!password.trim()) {
    errors.password = 'Enter your password.'
  }

  return errors
}

function validateSignUpEmail(email: string): string | undefined {
  const formatError = validateEmailFormat(email)

  if (formatError) {
    return formatError
  }

  const normalizedEmail = normalizeEmail(email)
  const emailDomain = normalizedEmail.slice(normalizedEmail.lastIndexOf('@') + 1)

  if (!ALLOWED_SIGN_UP_EMAIL_DOMAINS.includes(emailDomain)) {
    return 'Use your Hunter email (@myhunter.cuny.edu, @hunter.cuny.edu or @login.cuny.edu).'
  }

  const localPart = normalizedEmail.slice(0, normalizedEmail.lastIndexOf('@'))

  if (!SIGN_UP_LOCAL_PART_PATTERN.test(localPart)) {
    return 'Enter an email address in a valid format.'
  }

  return undefined
}

function validateSignUpPassword(password: string): string | undefined {
  if (!password) {
    return 'Enter a password.'
  }

  const meetsRequirements =
    password.length >= 8 &&
    /[A-Z]/.test(password) &&
    /[a-z]/.test(password) &&
    /\d/.test(password)

  if (!meetsRequirements) {
    return 'Use at least 8 characters, including an uppercase letter, a lowercase letter, and a number.'
  }

  return undefined
}

function validateName(name: string): string | undefined {
  const trimmedName = name.trim()

  if (!trimmedName) {
    return 'Enter your name.'
  }

  if (trimmedName.length > MAX_NAME_LENGTH) {
    return `Use ${MAX_NAME_LENGTH} characters or fewer.`
  }

  return undefined
}

// A password being chosen, with its confirmation: on the sign-up page, and on the verify page
// when it doesn't already know the password
export function validatePasswordFields(password: string, confirmPassword: string): PasswordErrors {
  const errors: PasswordErrors = {}
  const passwordError = validateSignUpPassword(password)

  if (passwordError) {
    errors.password = passwordError
  }

  if (!confirmPassword) {
    errors.confirmPassword = 'Confirm your password.'
  } else if (password && confirmPassword !== password) {
    errors.confirmPassword = 'Passwords do not match.'
  }

  return errors
}

export function validateSignUp(
  name: string,
  email: string,
  password: string,
  confirmPassword: string,
): SignUpErrors {
  const errors: SignUpErrors = {}
  const nameError = validateName(name)
  const emailError = validateSignUpEmail(email)

  if (nameError) {
    errors.name = nameError
  }

  if (emailError) {
    errors.email = emailError
  }

  return { ...errors, ...validatePasswordFields(password, confirmPassword) }
}

export function validateVerificationCode(code: string): string | undefined {
  if (!code) {
    return 'Enter the six-digit verification code.'
  }

  if (!/^\d{6}$/.test(code)) {
    return 'Enter exactly six digits.'
  }

  return undefined
}