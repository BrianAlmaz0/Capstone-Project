import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import RoomDiscussion from './RoomDiscussion'

const auth = vi.hoisted(() => ({ user: { _id: 'me' }, token: 'test-token' }))
vi.mock('../state/auth', () => ({ useAuth: () => auth }))
function setup() {
  const fetcher = vi.fn(async (_url: string, options?: RequestInit) => {
    if (options?.method !== 'GET') return new Response(null, { status: 204 })
    return new Response(JSON.stringify({ items: [{ _id: 'abc', authorName: 'Alex', category: 'locked', text: 'Door locked', createdAt: '2026-01-01T12:00:00Z', relevantUntil: '2026-01-01T13:00:00Z', likeCount: 3, liked: false, isOwner: false }], hasMore: false, reportingEnabled: true, isModerator: false }))
  })
  vi.stubGlobal('fetch', fetcher)
  render(<MemoryRouter><RoomDiscussion roomId="west-bldg-w503" /></MemoryRouter>)
  return fetcher
}
describe('room updates', () => {
  it('shows updates, ended labels, and does not offer editing someone else’s post', async () => {
    setup()
    expect(await screen.findByText('Door locked')).toBeInTheDocument()
    expect(screen.getByText(/Ended/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument()
  })
  it('posts a category and message and resets the form', async () => {
    const fetcher = setup()
    await screen.findByText('Door locked')
    await userEvent.type(screen.getByLabelText('Message'), 'Tutoring until 4')
    await userEvent.selectOptions(screen.getByLabelText('Category'), 'tutoring')
    await userEvent.click(screen.getByRole('button', { name: 'Post update' }))
    await waitFor(() => expect(fetcher).toHaveBeenCalledWith('/api/discussions/room/west-bldg-w503', expect.objectContaining({ method: 'POST', body: JSON.stringify({ text: 'Tutoring until 4', category: 'tutoring', relevantUntil: null }) })))
    expect(screen.getByLabelText('Message')).toHaveValue('')
  })
  it('likes a post and requests the selected sort and date filter', async () => {
    const fetcher = setup()
    await screen.findByText('Door locked')
    await userEvent.click(screen.getByRole('button', { name: 'Like update by Alex' }))
    await waitFor(() => expect(fetcher).toHaveBeenCalledWith('/api/discussions/post/abc/like', expect.objectContaining({ method: 'PUT' })))
    await userEvent.selectOptions(screen.getByLabelText('Sort'), 'likes')
    await userEvent.selectOptions(screen.getByLabelText('Show'), 'all')
    await waitFor(() => expect(fetcher).toHaveBeenCalledWith('/api/discussions/room/west-bldg-w503?sort=likes&period=all&offset=0', expect.anything()))
  })
  describe('local updates and edits', () => {
    type Item = Record<string, unknown>
    const makePost = (id: string, overrides: Item = {}): Item => ({
      _id: id, authorName: `Author${id}`, category: 'general', text: `Post ${id}`,
      createdAt: '2026-01-01T12:00:00Z', editedAt: null, relevantUntil: '2099-01-01T13:00:00Z',
      likeCount: 3, liked: false, isOwner: false, ...overrides,
    })
    function json(body: unknown, status = 200) {
      return new Response(JSON.stringify(body), { status })
    }
    function setupRoutes(routes: (url: string, method: string) => Response | null) {
      const fetcher = vi.fn(async (url: string, options?: RequestInit) => {
        return routes(url, options?.method ?? 'GET') ?? new Response(null, { status: 204 })
      })
      vi.stubGlobal('fetch', fetcher)
      render(<MemoryRouter><RoomDiscussion roomId="r1" /></MemoryRouter>)
      return fetcher
    }
    function bodyOf(fetcher: ReturnType<typeof vi.fn>, url: string, method: string) {
      const call = fetcher.mock.calls.find(c => c[0] === url && c[1]?.method === method)
      return JSON.parse(call?.[1].body)
    }
    const OWN_URL = '/api/discussions/post/own'
    const patchOptions = expect.objectContaining({ method: 'PATCH' })
    const page = (items: Item[], hasMore = false, isModerator = false) => {
      return json({ items, hasMore, isModerator })
    }
    const ownPost = makePost('own', { isOwner: true })
    const ownRoutes = (_url: string, method: string) => {
      if (method === 'GET') return page([ownPost])
      return null
    }

    it('edit without a new duration omits relevantUntil', async () => {
      const fetcher = setupRoutes(ownRoutes)
      await screen.findByText('Post own')
      await userEvent.click(screen.getByRole('button', { name: 'Edit' }))
      expect(screen.getByText(/current end time is kept/)).toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
      await waitFor(() => expect(fetcher).toHaveBeenCalledWith(OWN_URL, patchOptions))
      const body = bodyOf(fetcher, OWN_URL, 'PATCH')
      expect(body).toEqual({ text: 'Post own', category: 'general' })
      expect('relevantUntil' in body).toBe(false)
    })
    it('edit with a new duration sends relevantUntil', async () => {
      const fetcher = setupRoutes(ownRoutes)
      await screen.findByText('Post own')
      await userEvent.click(screen.getByRole('button', { name: 'Edit' }))
      await userEvent.selectOptions(screen.getByLabelText('Relevant for (optional)'), '60')
      await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
      await waitFor(() => expect(fetcher).toHaveBeenCalledWith(OWN_URL, patchOptions))
      const body = bodyOf(fetcher, OWN_URL, 'PATCH')
      expect(typeof body.relevantUntil).toBe('string')
    })
    const pagedRoutes = (url: string, method: string) => {
      if (method !== 'GET') return null
      if (url.endsWith('offset=0')) return page([makePost('a'), makePost('b')], true)
      return page([makePost('c')])
    }
    it('liking a post keeps posts loaded with Load more', async () => {
      setupRoutes(pagedRoutes)
      await screen.findByText('Post a')
      await userEvent.click(screen.getByRole('button', { name: 'Load more' }))
      await screen.findByText('Post c')
      await userEvent.click(screen.getByRole('button', { name: 'Like update by Authorc' }))
      const unlike = await screen.findByRole('button', { name: 'Unlike update by Authorc' })
      expect(unlike).toHaveTextContent('4')
      expect(screen.getByText('Post a')).toBeInTheDocument()
      expect(screen.getByText('Post b')).toBeInTheDocument()
    })
    it('deleting removes only that post', async () => {
      vi.spyOn(window, 'confirm').mockReturnValue(true)
      setupRoutes((_url, method) => {
        if (method !== 'GET') return null
        return page([makePost('a', { isOwner: true }), makePost('b')])
      })
      await screen.findByText('Post a')
      await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
      await waitFor(() => expect(screen.queryByText('Post a')).not.toBeInTheDocument())
      expect(screen.getByText('Post b')).toBeInTheDocument()
    })
    it('moderator remove still resolves the report when the post is already gone', async () => {
      vi.spyOn(window, 'confirm').mockReturnValue(true)
      const reportedPost = { text: 'Post a', roomId: 'r1', deletedAt: null }
      const report = { _id: 'rep1', postId: 'a', reason: 'Spam', post: [reportedPost] }
      const fetcher = setupRoutes((url, method) => {
        if (url.includes('/moderation') && method === 'GET') return json({ items: [report] })
        if (method === 'GET') return page([makePost('a')], false, true)
        if (url.endsWith('/post/a') && method === 'DELETE') return json({ error: 'Not found' }, 404)
        return null
      })
      await screen.findByText('Post a')
      await userEvent.click(screen.getByRole('button', { name: 'Review reports (all rooms)' }))
      await userEvent.click(await screen.findByRole('button', { name: 'Remove post' }))
      const resolveUrl = '/api/discussions/moderation/rep1'
      await waitFor(() => expect(fetcher).toHaveBeenCalledWith(resolveUrl, patchOptions))
    })
  })
})
