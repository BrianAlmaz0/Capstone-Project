import { describe, expect, it } from 'vitest'
import {
  validateLogin,
  validateSignUp,
  validateVerificationCode,
} from './validation'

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
  it('requires a Hunter student email', () => {
    expect(validateSignUp('student@example.com', 'Secret123', 'Secret123').email).toBe(
      'Use your Hunter student email address.',
    )
  })

  it('accepts a Hunter email when the domain casing differs', () => {
    expect(validateSignUp('student@MyHunter.CUNY.edu', 'Secret123', 'Secret123')).toEqual({})
  })

  it('rejects a password that misses a required character type', () => {
    expect(validateSignUp('student@myhunter.cuny.edu', 'secret123', 'secret123').password).toMatch(
      /uppercase/,
    )
  })

  it('asks for confirmation and reports a mismatch', () => {
    expect(validateSignUp('student@myhunter.cuny.edu', 'Secret123', '').confirmPassword).toBe(
      'Confirm your password.',
    )
    expect(
      validateSignUp('student@myhunter.cuny.edu', 'Secret123', 'Secret124').confirmPassword,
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
