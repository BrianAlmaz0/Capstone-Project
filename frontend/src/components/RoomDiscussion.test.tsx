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
})
