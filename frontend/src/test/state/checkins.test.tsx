import { act, cleanup, render, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../../state/auth'
import { CheckinsProvider, useCheckins } from '../../state/checkins'

const USER = { _id: '6650f1c2a1b2c3d4e5f60718', name: 'Ada', email: 'ada@myhunter.cuny.edu' }
const HOUR = 60 * 60 * 1000

function stubBackend(mine: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string) => {
      const bodies: Record<string, unknown> = {
        '/api/auth/me': USER,
        '/api/checkins/counts': { r1: 2 },
        '/api/checkins/mine': mine,
      }
      return new Response(JSON.stringify(bodies[path]), { status: 200 })
    }),
  )
}

function stay(endsAtOffset: number) {
  const now = Date.now()
  return {
    roomId: 'r1',
    startedAt: new Date(now - HOUR).toISOString(),
    endsAt: new Date(now + endsAtOffset).toISOString(),
  }
}

type Value = NonNullable<ReturnType<typeof useCheckins>>

function renderProvider() {
  const seen: Array<Value | null> = []
  let rerenderParent: () => void = () => {}

  function Consumer() {
    seen.push(useCheckins())
    return null
  }

  function Parent() {
    const [, setTick] = useState(0)
    rerenderParent = () => setTick((tick) => tick + 1)
    return (
      <CheckinsProvider>
        <Consumer />
      </CheckinsProvider>
    )
  }

  render(
    <MemoryRouter initialEntries={['/spaces']}>
      <AuthProvider>
        <Parent />
      </AuthProvider>
    </MemoryRouter>,
  )
  return { seen, rerenderParent: () => act(rerenderParent) }
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('CheckinsProvider', () => {
  it('gives consumers the same value object when nothing changed', async () => {
    localStorage.setItem('auth_token', 'test-token')
    stubBackend(stay(HOUR))
    const { seen, rerenderParent } = renderProvider()
    await waitFor(() => expect(seen.at(-1)?.mine?.roomId).toBe('r1'))

    const before = seen.at(-1)
    rerenderParent()

    expect(seen.at(-1)).toBe(before)
  })

  it('does not expose an expired stay as mine', async () => {
    localStorage.setItem('auth_token', 'test-token')
    stubBackend(stay(-1000))
    const { seen } = renderProvider()
    await waitFor(() => expect(seen.at(-1)?.counts).toEqual({ r1: 2 }))

    expect(seen.at(-1)?.mine).toBeNull()
  })

  describe('when logged out', () => {
    const LOGIN_MESSAGE = 'Please log in again to continue.'

    async function renderLoggedOut() {
      stubBackend(null)
      const rendered = renderProvider()
      await waitFor(() => expect(rendered.seen.at(-1)?.counts).toEqual({ r1: 2 }))
      const fetchMock = vi.mocked(fetch)
      const requestsBefore = fetchMock.mock.calls.length
      return { value: rendered.seen.at(-1)!, fetchMock, requestsBefore }
    }

    it('rejects save and makes no request', async () => {
      const { value, fetchMock, requestsBefore } = await renderLoggedOut()

      await expect(value.save('r1', 30)).rejects.toThrow(LOGIN_MESSAGE)

      expect(fetchMock.mock.calls).toHaveLength(requestsBefore)
    })

    it('rejects leave and makes no request', async () => {
      const { value, fetchMock, requestsBefore } = await renderLoggedOut()

      await expect(value.leave()).rejects.toThrow(LOGIN_MESSAGE)

      expect(fetchMock.mock.calls).toHaveLength(requestsBefore)
    })
  })
})
