import type { Post, PostEdit, Results } from '../api/discussions'
import { TIME_ZONE } from './newYorkTime'

// Local list updates keep posts loaded with "Load more" on screen after an action.
export function withLikeToggled(results: Results, postId: string): Results {
  const items = results.items.map((post) => {
    if (post._id !== postId) return post
    return { ...post, liked: !post.liked, likeCount: post.likeCount + (post.liked ? -1 : 1) }
  })
  return { ...results, items }
}

export function withPostEdited(results: Results, postId: string, edit: PostEdit): Results {
  const items = results.items.map((post) => {
    if (post._id !== postId) return post
    return { ...post, ...edit, editedAt: new Date().toISOString() }
  })
  return { ...results, items }
}

export function withoutPost(results: Results, postId: string): Results {
  return { ...results, items: results.items.filter((post) => post._id !== postId) }
}

// Adds a newly loaded page, skipping posts that are already on screen.
export function withPageAppended(previous: Results, page: Results): Results {
  const known = new Set(previous.items.map((post) => post._id))
  const fresh = page.items.filter((post) => !known.has(post._id))
  return { ...page, items: [...previous.items, ...fresh] }
}

export function formatPostDate(value: string): string {
  return new Date(value).toLocaleString('en-US', {
    timeZone: TIME_ZONE,
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function authorInitials(post: Post): string {
  return post.authorName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase()
}
