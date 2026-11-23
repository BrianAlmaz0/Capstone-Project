// Calls to the backend's /api/auth routes.
import { apiRequestJson } from './request'

export type PublicUser = {
  _id: string
  name: string
  email: string
  role: 'student' | 'admin'
  status: 'active' | 'suspended'
}

export type SignupReply = {
  message: string
  email: string
  // false when the account was created but the verification email couldn't be sent
  emailSent: boolean
}

export type SessionReply = {
  user: PublicUser
  token: string
}

export function signup(input: { name: string; email: string; password: string }) {
  return apiRequestJson<SignupReply>('/api/auth/signup', { method: 'POST', body: input })
}

// The password becomes the account's password (see backend/routes/auth.js for why)
export function verifyEmail(input: { email: string; code: string; password: string }) {
  return apiRequestJson<SessionReply>('/api/auth/verify-email', { method: 'POST', body: input })
}

export function resendCode(input: { email: string }) {
  return apiRequestJson<{ message: string }>('/api/auth/resend-code', {
    method: 'POST',
    body: input,
  })
}

// Same reply whether or not the account exists
export function forgotPassword(input: { email: string }) {
  return apiRequestJson<{ message: string }>('/api/auth/forgot-password', {
    method: 'POST',
    body: input,
  })
}

// Sets the new password with the emailed code, and logs the student in
export function resetPassword(input: { email: string; code: string; password: string }) {
  return apiRequestJson<SessionReply>('/api/auth/reset-password', { method: 'POST', body: input })
}

export function login(input: { email: string; password: string }) {
  return apiRequestJson<SessionReply>('/api/auth/login', { method: 'POST', body: input })
}

export function getMe(token: string) {
  return apiRequestJson<PublicUser>('/api/auth/me', { token })
}
