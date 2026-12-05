import { act, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, apiRequest } from '../../api/request'
import { AuthProvider, useAuth } from '../../state/auth'

const TOKEN_KEY = 'auth_token'

function AuthStatus() {
  const { token, isRestoring } = useAuth()
  return <p>{isRestoring ? 'restoring' : `token: ${token ?? 'none'}`}</p>
}

function renderWithSavedToken() {
  localStorage.setItem(TOKEN_KEY, 'saved-token')
  render(
    <AuthProvider>
      <AuthStatus />
    </AuthProvider>,
  )
}

afterEach(() => {
  localStorage.clear()
  vi.unstubAllGlobals()
})

describe('restoring a saved login', () => {
  it('clears the token from memory and storage when the server rejects it', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ error: 'Invalid token' }), { status: 401 })),
    )

    renderWithSavedToken()

    expect(await screen.findByText('token: none')).toBeInTheDocument()
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull()
  })

  it('keeps the token when the server cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))

    renderWithSavedToken()

    await waitFor(() => expect(screen.queryByText('restoring')).not.toBeInTheDocument())
    expect(screen.getByText('token: saved-token')).toBeInTheDocument()
    expect(localStorage.getItem(TOKEN_KEY)).toBe('saved-token')
  })
})

describe('a login that stops working mid-session', () => {
  function reply(status: number, body: unknown) {
    return async () => new Response(JSON.stringify(body), { status })
  }

  it('logs the student out when the backend refuses the token', async () => {
    // The saved token restores fine, then a later request finds it expired
    vi.stubGlobal('fetch', vi.fn(reply(200, { _id: 'u1', name: 'Ana', email: 'a@myhunter.cuny.edu' })))
    renderWithSavedToken()
    expect(await screen.findByText('token: saved-token')).toBeInTheDocument()

    vi.stubGlobal('fetch', vi.fn(reply(401, { error: 'Invalid or expired token', code: 'AUTH_REQUIRED' })))
    let error: unknown
    await act(async () => {
      error = await apiRequest('/api/checkins/mine', { method: 'PUT', token: 'saved-token' }).catch((e) => e)
    })

    expect((error as ApiError).message).toBe('Your login has expired. Please log in again.')
    expect(screen.getByText('token: none')).toBeInTheDocument()
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull()
  })

  it('stays logged in after a 401 that is not about the token, such as a wrong password', async () => {
    vi.stubGlobal('fetch', vi.fn(reply(200, { _id: 'u1', name: 'Ana', email: 'a@myhunter.cuny.edu' })))
    renderWithSavedToken()
    expect(await screen.findByText('token: saved-token')).toBeInTheDocument()

    vi.stubGlobal('fetch', vi.fn(reply(401, { error: 'Incorrect password' })))
    await act(async () => {
      await apiRequest('/api/users/me', { method: 'DELETE', token: 'saved-token' }).catch(() => {})
    })

    expect(screen.getByText('token: saved-token')).toBeInTheDocument()
  })
})
