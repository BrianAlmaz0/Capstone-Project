import { render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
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
