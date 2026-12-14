// The one way the frontend calls the backend. In development, Vite forwards /api to the backend
// (vite.config.ts).
// In production, VITE_API_URL can point at a separately deployed API (for example, Render).
// Leave it unset locally so the Vite proxy continues to handle relative /api requests.
const API_BASE_URL = import.meta.env.VITE_API_URL ?? ''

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

export type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  token?: string | null
}

const UNEXPECTED_REPLY = 'The server sent a reply we could not read. Try again in a moment.'
const LOGIN_EXPIRED = 'Your login has expired. Please log in again.'

// The backend sends this code with a 401 when the token stopped working (expired, invalid, or
// the account was deleted). A wrong password is also a 401, but without it.
const AUTH_REQUIRED = 'AUTH_REQUIRED'

// Set by the auth provider (src/state/auth.tsx), so a token that stops working mid-session
// logs the student out instead of leaving the header showing them as logged in.
let onLoginExpired: (() => void) | null = null

export function setLoginExpiredHandler(handler: (() => void) | null) {
  onLoginExpired = handler
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

// Resolves to undefined when the reply has no body (for example 204 No Content).
export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T | undefined> {
  const headers: Record<string, string> = {}
  if (options.body !== undefined) headers['Content-Type'] = 'application/json'
  if (options.token) headers.Authorization = `Bearer ${options.token}`

  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    })
  } catch {
    throw new ApiError(0, "Can't reach the server. Check your connection and try again.")
  }

  const text = await response.text()
  let parsed: unknown
  let readable = true
  try {
    parsed = text ? JSON.parse(text) : undefined
  } catch {
    // Not JSON (for example a gateway error page): handled below by the status code
    readable = false
  }
  const body = isRecord(parsed) ? parsed : {}

  if (!response.ok) {
    if (response.status === 401 && options.token && body.code === AUTH_REQUIRED) {
      onLoginExpired?.()
      throw new ApiError(response.status, LOGIN_EXPIRED, body)
    }
    const message =
      typeof body.error === 'string'
        ? body.error
        : response.status >= 500
          ? 'The server had a problem. Try again in a moment.'
          : `Request failed (${response.status}).`
    throw new ApiError(response.status, message, body)
  }
  if (!readable) throw new ApiError(response.status, UNEXPECTED_REPLY)
  return parsed as T | undefined
}

// For routes that always reply with a body: an empty reply is reported, not passed on.
export async function apiRequestJson<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const reply = await apiRequest<T>(path, options)
  if (reply === undefined) throw new ApiError(200, UNEXPECTED_REPLY)
  return reply
}
