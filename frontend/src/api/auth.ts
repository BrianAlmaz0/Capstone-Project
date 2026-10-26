// Calls to the backend's /api/auth routes. In development, Vite forwards /api to the backend (vite.config.ts).

export type PublicUser = {
  _id: string
  name: string
  email: string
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

// Thrown for any reply that isn't OK, and when the server can't be reached (status 0).
// `message` is the backend's { error } text, ready to show to the student.
export class ApiError extends Error {
  readonly status: number
  readonly body: Record<string, unknown>

  constructor(status: number, message: string, body: Record<string, unknown> = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.body = body
  }
}

type RequestOptions = {
  method?: 'GET' | 'POST'
  body?: unknown
  token?: string
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {}
  if (options.body !== undefined) headers['Content-Type'] = 'application/json'
  if (options.token) headers.Authorization = `Bearer ${options.token}`

  let response: Response
  try {
    response = await fetch(path, {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    })
  } catch {
    throw new ApiError(0, "Can't reach the server. Check your connection and try again.")
  }

  const text = await response.text()
  let body: Record<string, unknown> = {}
  try {
    body = text ? (JSON.parse(text) as Record<string, unknown>) : {}
  } catch {
    // Not JSON (for example a gateway error page): handled below by the status code
  }

  if (!response.ok) {
    const message =
      typeof body.error === 'string'
        ? body.error
        : response.status >= 500
          ? 'The server had a problem. Try again in a moment.'
          : `Request failed (${response.status}).`
    throw new ApiError(response.status, message, body)
  }
  return body as T
}

export function signup(input: { name: string; email: string; password: string }) {
  return request<SignupReply>('/api/auth/signup', { method: 'POST', body: input })
}

// The password becomes the account's password (see backend/routes/auth.js for why)
export function verifyEmail(input: { email: string; code: string; password: string }) {
  return request<SessionReply>('/api/auth/verify-email', { method: 'POST', body: input })
}

export function resendCode(input: { email: string }) {
  return request<{ message: string }>('/api/auth/resend-code', { method: 'POST', body: input })
}

export function login(input: { email: string; password: string }) {
  return request<SessionReply>('/api/auth/login', { method: 'POST', body: input })
}

export function getMe(token: string) {
  return request<PublicUser>('/api/auth/me', { token })
}
