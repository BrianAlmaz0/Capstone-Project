import { useRef } from 'react'
import { Link } from 'react-router-dom'
import DiscussionComposer from './discussion/DiscussionComposer'
import DiscussionFilters from './discussion/DiscussionFilters'
import DiscussionPost from './discussion/DiscussionPost'
import ModerationQueue from './discussion/ModerationQueue'
import { useDiscussion } from './discussion/useDiscussion'

export default function RoomDiscussion({ roomId }: { roomId: string }) {
  const panel = useRef<HTMLElement>(null)
  const discussion = useDiscussion(roomId, panel)
  const { user, list, composer, moderation, busy, notice } = discussion
  const { result, loading, error } = list
  const showEmptyNotice = !loading && !error && !result.items.length

  return <section
    id="room-updates"
    ref={panel}
    className="room-discussion"
    aria-labelledby="room-updates-title"
  >
    <h2 id="room-updates-title">Room Updates</h2>
    {user ? <DiscussionComposer
      isEditing={Boolean(composer.editing)}
      text={composer.text}
      category={composer.category}
      duration={composer.duration}
      busy={busy}
      onTextChange={composer.setText}
      onCategoryChange={composer.setCategory}
      onDurationChange={composer.setDuration}
      onCancelEdit={composer.reset}
      onSubmit={discussion.handleSubmit}
    /> : <p><Link to="/login">Log in</Link> to post updates, like, or report.</p>}
    <DiscussionFilters
      sort={list.sort}
      period={list.period}
      busy={busy}
      loading={loading}
      onSortChange={list.setSort}
      onPeriodChange={list.setPeriod}
      onRefresh={() => void list.load()}
    />
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {loading && <p role="status">Loading updates…</p>}
    {showEmptyNotice && <p>No updates for this time period. Be the first to share one.</p>}
    {result.items.map((post) => <DiscussionPost
      key={post._id}
      post={post}
      isSignedIn={Boolean(user)}
      isModerator={result.isModerator}
      reportingEnabled={result.reportingEnabled}
      busy={busy}
      isReporting={discussion.reporting === post._id}
      reason={discussion.reason}
      onLike={discussion.like}
      onEdit={discussion.startEditing}
      onDelete={discussion.confirmAndDelete}
      onStartReport={discussion.startReport}
      onReasonChange={discussion.setReason}
      onSendReport={discussion.handleSendReport}
      onCancelReport={discussion.cancelReport}
    />)}
    {result.hasMore && <button
      disabled={loading || busy}
      onClick={() => void list.load(result.items.length)}
    >Load more</button>}
    {result.isModerator && <ModerationQueue
      reports={moderation.reports}
      busy={busy}
      onOpen={discussion.openReports}
      onRemove={discussion.removeReported}
      onDismiss={discussion.dismissReport}
    />}
  </section>
}
