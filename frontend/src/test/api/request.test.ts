import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, apiRequest, apiRequestJson } from '../../api/request'

function stubFetch(respond: () => Promise<Response>) {
  const fetchMock = vi.fn(respond)
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

async function catchError(promise: Promise<unknown>) {
  try {
    await promise
  } catch (error) {
    return error
  }
  throw new Error('Expected the request to fail')
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('apiRequest', () => {
  it('turns a network failure into an ApiError with status 0', async () => {
    stubFetch(() => Promise.reject(new TypeError('Failed to fetch')))

    const error = await catchError(apiRequest('/api/x'))

    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).status).toBe(0)
    expect((error as ApiError).message).toBe(
      "Can't reach the server. Check your connection and try again.",
    )
  })

  it('reports a non-JSON 502 as a server problem, not a parse error', async () => {
    stubFetch(async () => new Response('<html>Bad Gateway</html>', { status: 502 }))

    const error = await catchError(apiRequest('/api/x'))

    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).status).toBe(502)
    expect((error as ApiError).message).toBe('The server had a problem. Try again in a moment.')
  })

  it('reports an empty 500 body as a server problem', async () => {
    stubFetch(async () => new Response('', { status: 500 }))

    const error = await catchError(apiRequest('/api/x'))

    expect((error as ApiError).message).toBe('The server had a problem. Try again in a moment.')
  })

  it('uses the { error } message and status from the backend', async () => {
    const reply = JSON.stringify({ error: 'Room not found' })
    stubFetch(async () => new Response(reply, { status: 404 }))

    const error = await catchError(apiRequest('/api/x'))

    expect((error as ApiError).status).toBe(404)
    expect((error as ApiError).message).toBe('Room not found')
  })

  it('does not show a parse error when a successful reply is not JSON', async () => {
    stubFetch(async () => new Response('<html>oops</html>', { status: 200 }))

    const error = await catchError(apiRequest('/api/x'))

    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).message).not.toMatch(/JSON/i)
  })

  it('resolves to undefined for a 204', async () => {
    stubFetch(async () => new Response(null, { status: 204 }))

    await expect(apiRequest('/api/x', { method: 'DELETE' })).resolves.toBeUndefined()
  })

  it('returns the parsed body', async () => {
    stubFetch(async () => new Response(JSON.stringify({ count: 3 }), { status: 200 }))

    await expect(apiRequest('/api/x')).resolves.toEqual({ count: 3 })
  })

  it('sends the token as a bearer Authorization header', async () => {
    const fetchMock = stubFetch(async () => new Response('{}', { status: 200 }))

    await apiRequest('/api/x', { token: 'abc' })

    const init = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect((init[1].headers as Record<string, string>).Authorization).toBe('Bearer abc')
  })

  it('sends a JSON body with a Content-Type header', async () => {
    const fetchMock = stubFetch(async () => new Response('{}', { status: 200 }))

    await apiRequest('/api/x', { method: 'PATCH', body: { text: 'hi' } })

    const init = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1]
    expect(init.method).toBe('PATCH')
    expect(init.body).toBe('{"text":"hi"}')
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('application/json')
  })
})

describe('apiRequestJson', () => {
  it('reports an empty reply instead of returning undefined', async () => {
    stubFetch(async () => new Response(null, { status: 204 }))

    const error = await catchError(apiRequestJson('/api/x'))

    expect(error).toBeInstanceOf(ApiError)
  })
})
