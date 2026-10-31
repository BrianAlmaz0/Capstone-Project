import { describe, expect, it } from 'vitest'
import {
  validateLogin,
  validateSignUp,
  validateVerificationCode,
} from '../../utils/validation'

describe('login validation', () => {
  it('requires an email and a password', () => {
    expect(validateLogin('  ', '   ')).toEqual({
      email: 'Enter your email address.',
      password: 'Enter your password.',
    })
  })

  it('rejects an email that is not a valid address', () => {
    expect(validateLogin('student', 'secret').email).toBe(
      'Enter an email address in a valid format.',
    )
  })

  it('accepts a non-Hunter email because login does not check the student domain', () => {
    expect(validateLogin('student@example.com', 'secret')).toEqual({})
  })
})

describe('sign-up validation', () => {
  const NAME = 'Ada Lovelace'

  it('requires a name of 100 characters or fewer', () => {
    expect(validateSignUp('  ', 'student@myhunter.cuny.edu', 'Secret123', 'Secret123').name).toBe(
      'Enter your name.',
    )
    expect(
      validateSignUp('a'.repeat(101), 'student@myhunter.cuny.edu', 'Secret123', 'Secret123').name,
    ).toBe('Use 100 characters or fewer.')
  })

  it('requires a Hunter or CUNY Login email', () => {
    expect(validateSignUp(NAME, 'student@example.com', 'Secret123', 'Secret123').email).toMatch(
      /Use your Hunter email/,
    )
  })

  it.each(['hunter.cuny.edu', 'myhunter.cuny.edu', 'login.cuny.edu'])(
    'accepts @%s, which the backend also accepts',
    (domain) => {
      expect(validateSignUp(NAME, `student@${domain}`, 'Secret123', 'Secret123')).toEqual({})
    },
  )

  it('accepts a Hunter email when the domain casing differs', () => {
    expect(validateSignUp(NAME, 'student@MyHunter.CUNY.edu', 'Secret123', 'Secret123')).toEqual({})
  })

  it.each(['someone,x@myhunter.cuny.edu', '"someone"@myhunter.cuny.edu', 'some<one>@myhunter.cuny.edu'])(
    'rejects %s, which a mail program could read as another recipient',
    (email) => {
      expect(validateSignUp(NAME, email, 'Secret123', 'Secret123').email).toBe(
        'Enter an email address in a valid format.',
      )
    },
  )

  it('rejects a password that misses a required character type', () => {
    expect(
      validateSignUp(NAME, 'student@myhunter.cuny.edu', 'secret123', 'secret123').password,
    ).toMatch(/uppercase/)
  })

  it('asks for confirmation and reports a mismatch', () => {
    expect(validateSignUp(NAME, 'student@myhunter.cuny.edu', 'Secret123', '').confirmPassword).toBe(
      'Confirm your password.',
    )
    expect(
      validateSignUp(NAME, 'student@myhunter.cuny.edu', 'Secret123', 'Secret124').confirmPassword,
    ).toBe('Passwords do not match.')
  })
})

describe('verification code validation', () => {
  it('requires six digits', () => {
    expect(validateVerificationCode('')).toBe('Enter the six-digit verification code.')
    expect(validateVerificationCode('12345')).toBe('Enter exactly six digits.')
    expect(validateVerificationCode('12ab56')).toBe('Enter exactly six digits.')
    expect(validateVerificationCode('123456')).toBeUndefined()
  })
})
