import type { FormEvent } from 'react'
import type { Post } from '../../api/discussions'
import { authorInitials, formatPostDate } from '../../utils/discussionPosts'
import ReportForm from './ReportForm'

type DiscussionPostProps = {
  post: Post
  isSignedIn: boolean
  isModerator: boolean
  reportingEnabled: boolean
  busy: boolean
  isReporting: boolean
  reason: string
  onLike: (post: Post) => void
  onEdit: (post: Post) => void
  onDelete: (postId: string) => void
  onStartReport: (postId: string) => void
  onReasonChange: (reason: string) => void
  onSendReport: (event: FormEvent, postId: string) => void
  onCancelReport: () => void
}

export default function DiscussionPost({
  post,
  isSignedIn,
  isModerator,
  reportingEnabled,
  busy,
  isReporting,
  reason,
  onLike,
  onEdit,
  onDelete,
  onStartReport,
  onReasonChange,
  onSendReport,
  onCancelReport,
}: DiscussionPostProps) {
  const endTime = post.relevantUntil ? Date.parse(post.relevantUntil) : null
  const hasEnded = endTime !== null && endTime <= Date.now()
  const relevance = hasEnded ? 'Ended' : 'Relevant until'

  return <article className="room-discussion__post">
    <span className="room-discussion__avatar" aria-hidden="true">{authorInitials(post)}</span>
    <div className="room-discussion__post-body">
      <div className="room-discussion__meta">
        <strong>{post.authorName}</strong>
        <span className={`room-discussion__tag room-discussion__tag--${post.category}`}>
          {post.category}
        </span>
      </div>
      <div className="room-discussion__date">
        <time dateTime={post.createdAt}>{formatPostDate(post.createdAt)}</time>
        {post.editedAt && <small> · Edited</small>}
      </div>
      {post.relevantUntil && (
        <small>{relevance} · {formatPostDate(post.relevantUntil)}</small>
      )}
      <p className="room-discussion__message">{post.text}</p>
      <div className="room-discussion__actions">
        <button
          disabled={!isSignedIn || busy}
          aria-pressed={post.liked}
          aria-label={`${post.liked ? 'Unlike' : 'Like'} update by ${post.authorName}`}
          onClick={() => onLike(post)}
        >{post.liked ? '♥' : '♡'} {post.likeCount}</button>
        {post.isOwner && <button disabled={busy} onClick={() => onEdit(post)}>Edit</button>}
        {(post.isOwner || isModerator) && <button
          disabled={busy}
          onClick={() => onDelete(post._id)}
        >Delete</button>}
        {isSignedIn && !post.isOwner && reportingEnabled && <button
          disabled={busy}
          onClick={() => onStartReport(post._id)}
        >Report</button>}
      </div>
      {isReporting && <ReportForm
        reason={reason}
        busy={busy}
        onReasonChange={onReasonChange}
        onSubmit={(event) => onSendReport(event, post._id)}
        onCancel={onCancelReport}
      />}
    </div>
  </article>
}
