// Calls to the backend's /api/discussions routes (room updates and their moderation).
import { apiRequest, apiRequestJson } from './request'

export type Post = {
  _id: string
  authorName: string
  category: string
  text: string
  createdAt: string
  editedAt: string | null
  relevantUntil: string | null
  likeCount: number
  liked: boolean
  isOwner: boolean
}

export type Results = {
  items: Post[]
  hasMore: boolean
  isModerator: boolean
  reportingEnabled: boolean
}

export type Report = {
  _id: string
  postId: string
  reason: string
  post: { text: string; roomId: string; deletedAt: string | null }[]
}

export type PostEdit = { text: string; category: string; relevantUntil?: string }

export type NewPost = { text: string; category: string; relevantUntil: string | null }

export type ListQuery = { sort: string; period: string; offset: number }

// The token is optional: signed-in students also get their own likes and ownership flags
export function listPosts(roomId: string, query: ListQuery, token: string | null) {
  const params = new URLSearchParams({
    sort: query.sort,
    period: query.period,
    offset: String(query.offset),
  })
  return apiRequestJson<Results>(
    `/api/discussions/room/${encodeURIComponent(roomId)}?${params}`,
    { token },
  )
}

export async function createPost(token: string, roomId: string, post: NewPost) {
  await apiRequest(`/api/discussions/room/${encodeURIComponent(roomId)}`, {
    method: 'POST',
    token,
    body: post,
  })
}

export async function editPost(token: string, postId: string, edit: PostEdit) {
  await apiRequest(`/api/discussions/post/${encodeURIComponent(postId)}`, {
    method: 'PATCH',
    token,
    body: edit,
  })
}

export async function deletePost(token: string, postId: string) {
  await apiRequest(`/api/discussions/post/${encodeURIComponent(postId)}`, {
    method: 'DELETE',
    token,
  })
}

export async function likePost(token: string, postId: string) {
  await apiRequest(`/api/discussions/post/${encodeURIComponent(postId)}/like`, {
    method: 'PUT',
    token,
  })
}

export async function unlikePost(token: string, postId: string) {
  await apiRequest(`/api/discussions/post/${encodeURIComponent(postId)}/like`, {
    method: 'DELETE',
    token,
  })
}

export async function reportPost(token: string, postId: string, reason: string) {
  await apiRequest(`/api/discussions/post/${encodeURIComponent(postId)}/report`, {
    method: 'POST',
    token,
    body: { reason },
  })
}

export async function listReports(token: string) {
  const reply = await apiRequestJson<{ items: Report[] }>('/api/discussions/moderation', {
    token,
  })
  return reply.items
}

export async function resolveReport(token: string, reportId: string) {
  await apiRequest(`/api/discussions/moderation/${encodeURIComponent(reportId)}`, {
    method: 'PATCH',
    token,
  })
}
