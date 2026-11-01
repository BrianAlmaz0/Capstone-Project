import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../state/auth'

type Post = { _id: string; authorName: string; category: string; text: string; createdAt: string; editedAt: string | null; relevantUntil: string | null; likeCount: number; liked: boolean; isOwner: boolean }
type Results = { items: Post[]; hasMore: boolean; isModerator: boolean; reportingEnabled: boolean }
type Report = { _id: string; postId: string; reason: string; post: { text: string; roomId: string; deletedAt: string | null }[] }
const categories = ['general', 'locked', 'event', 'tutoring']
export async function discussionRequest(path: string, token: string | null, method = 'GET', body?: unknown) {
  const response = await fetch(`/api/discussions${path}`, { method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  if (response.status === 204) return null
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || 'Room updates could not be loaded.')
  return data
}
const dateLabel = (value: string) => new Date(value).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

export default function RoomDiscussion({ roomId }: { roomId: string }) {
  const { user, token } = useAuth()
  const { hash } = useLocation()
  const panel = useRef<HTMLElement>(null)
  const requestId = useRef(0)
  const [sort, setSort] = useState('recent')
  const [period, setPeriod] = useState('today')
  const [result, setResult] = useState<Results>({ items: [], hasMore: false, isModerator: false, reportingEnabled: false })
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [category, setCategory] = useState('general')
  const [duration, setDuration] = useState('')
  const [reporting, setReporting] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const [reports, setReports] = useState<Report[] | null>(null)
  const load = useCallback(async (offset = 0) => {
    const current = ++requestId.current
    setLoading(true); setError('')
    try {
      const data: Results = await discussionRequest(`/room/${encodeURIComponent(roomId)}?sort=${sort}&period=${period}&offset=${offset}`, user ? token : null)
      if (!data || !Array.isArray(data.items)) throw new Error('Room updates returned an unexpected response. Please retry.')
      if (current === requestId.current) setResult(previous => ({ ...data, items: offset ? [...previous.items, ...data.items.filter(item => !previous.items.some(old => old._id === item._id))] : data.items }))
    } catch (e) { if (current === requestId.current) setError(e instanceof Error ? e.message : 'Could not load updates.') }
    finally { if (current === requestId.current) setLoading(false) }
  }, [roomId, sort, period, user, token])
  useEffect(() => { setResult({ items: [], hasMore: false, isModerator: false, reportingEnabled: false }); void load(); return () => { requestId.current++ } }, [load])
  useEffect(() => { if (hash === '#room-updates') panel.current?.scrollIntoView?.({ block: 'start' }) }, [hash])
  async function act(action: () => Promise<void>) {
    setBusy(true); setError(''); setNotice('')
    try { await action() } catch (e) { setError(e instanceof Error ? e.message : 'Could not save. Please retry.') }
    finally { setBusy(false) }
  }
  function resetForm() { setEditing(null); setText(''); setCategory('general'); setDuration('') }
  return <section id="room-updates" ref={panel} className="room-discussion" aria-labelledby="room-updates-title">
    <h2 id="room-updates-title">Room Updates</h2>
    {user ? <form className="room-discussion__form" onSubmit={event => { event.preventDefault(); void act(async () => {
      await discussionRequest(editing ? `/post/${editing}` : `/room/${encodeURIComponent(roomId)}`, token, editing ? 'PATCH' : 'POST', {
        text, category, relevantUntil: duration ? new Date(Date.now() + Number(duration) * 60000).toISOString() : null,
      }); resetForm(); setNotice('Update saved. If it is not shown, try All time.'); await load()
    }) }}>
      {editing && <h3>Edit your update</h3>}
      <textarea aria-label="Message" required maxLength={500} rows={3} value={text} onChange={e => setText(e.target.value)} placeholder="Share an update about this room…" />
      <div className="room-discussion__composer-options">
        <select aria-label="Category" value={category} onChange={e => setCategory(e.target.value)}>{categories.map(c => <option key={c} value={c}>{c === 'general' ? 'General update' : c[0].toUpperCase() + c.slice(1)}</option>)}</select>
        <select aria-label="Relevant for (optional)" value={duration} onChange={e => setDuration(e.target.value)}><option value="">Add end time</option><option value="30">Ends in 30 minutes</option><option value="60">Ends in 1 hour</option><option value="120">Ends in 2 hours</option><option value="240">Ends in 4 hours</option></select>
      </div>
      {editing && <small>Choose a new duration to replace the previous end time.</small>}
      <div className="room-discussion__composer-footer"><small>{text.length}/500</small><div className="room-discussion__actions">{editing && <button type="button" onClick={resetForm}>Cancel edit</button>}<button className="room-discussion__submit" disabled={busy || !text.trim()}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Post update'}</button></div></div>
    </form> : <p><Link to="/login">Log in</Link> to post updates, like, or report.</p>}
    <div className="room-discussion__filters">
      <label>Sort<select disabled={busy} value={sort} onChange={e => setSort(e.target.value)}><option value="recent">Most recent</option><option value="likes">Most liked</option></select></label>
      <label>Show<select disabled={busy} value={period} onChange={e => setPeriod(e.target.value)}><option value="today">Today</option><option value="week">Past week</option><option value="all">All time</option></select></label>
      <button disabled={loading || busy} onClick={() => void load()}>Refresh</button>
    </div>
    {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
    {loading && <p role="status">Loading updates…</p>}
    {!loading && !error && !result.items.length && <p>No updates for this time period. Be the first to share one.</p>}
    {result.items.map(post => <article className="room-discussion__post" key={post._id}>
      <span className="room-discussion__avatar" aria-hidden="true">{post.authorName.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase()}</span>
      <div className="room-discussion__post-body">
      <div className="room-discussion__meta"><strong>{post.authorName}</strong><span className={`room-discussion__tag room-discussion__tag--${post.category}`}>{post.category}</span></div>
      <div className="room-discussion__date"><time dateTime={post.createdAt}>{dateLabel(post.createdAt)}</time>{post.editedAt && <small> · Edited</small>}</div>
      {post.relevantUntil && <small>{Date.parse(post.relevantUntil) <= Date.now() ? 'Ended' : 'Relevant until'} · {dateLabel(post.relevantUntil)}</small>}
      <p className="room-discussion__message">{post.text}</p>
      <div className="room-discussion__actions">
        <button disabled={!user || busy} aria-pressed={post.liked} aria-label={`${post.liked ? 'Unlike' : 'Like'} update by ${post.authorName}`} onClick={() => void act(async () => { await discussionRequest(`/post/${post._id}/like`, token, post.liked ? 'DELETE' : 'PUT'); await load() })}>{post.liked ? '♥' : '♡'} {post.likeCount}</button>
        {post.isOwner && <button disabled={busy} onClick={() => { setEditing(post._id); setText(post.text); setCategory(post.category); setDuration(''); panel.current?.scrollIntoView?.({ block: 'start' }) }}>Edit</button>}
        {(post.isOwner || result.isModerator) && <button disabled={busy} onClick={() => { if (window.confirm('Delete this update?')) void act(async () => { await discussionRequest(`/post/${post._id}`, token, 'DELETE'); await load() }) }}>Delete</button>}
        {user && !post.isOwner && result.reportingEnabled && <button disabled={busy} onClick={() => { setReporting(post._id); setReason('') }}>Report</button>}
      </div>
      {reporting === post._id && <form onSubmit={e => { e.preventDefault(); void act(async () => { await discussionRequest(`/post/${post._id}/report`, token, 'POST', { reason }); setReporting(null); setNotice('Report sent for moderator review.') }) }}>
        <label>Reason for reporting<textarea required maxLength={300} value={reason} onChange={e => setReason(e.target.value)} /></label><button disabled={busy || !reason.trim()}>Send report</button><button type="button" onClick={() => setReporting(null)}>Cancel</button>
      </form>}
      </div>
    </article>)}
    {result.hasMore && <button disabled={loading || busy} onClick={() => void load(result.items.length)}>Load more</button>}
    {result.isModerator && <div className="room-discussion__moderation"><button disabled={busy} onClick={() => void act(async () => setReports((await discussionRequest('/moderation', token)).items))}>Review reports (all rooms)</button>
      {reports?.length === 0 && <p>No pending reports.</p>}
      {reports?.map(report => <article key={report._id}><strong>{report.post[0]?.roomId}</strong><p>{report.post[0]?.text || 'Post unavailable'}</p><p>Report: {report.reason}</p>
        {!report.post[0]?.deletedAt && report.post.length > 0 && <button disabled={busy} onClick={() => { if (window.confirm('Remove this reported update?')) void act(async () => { await discussionRequest(`/post/${report.postId}`, token, 'DELETE'); await discussionRequest(`/moderation/${report._id}`, token, 'PATCH'); setReports((await discussionRequest('/moderation', token)).items); await load() }) }}>Remove post</button>}
        <button disabled={busy} onClick={() => void act(async () => { await discussionRequest(`/moderation/${report._id}`, token, 'PATCH'); setReports((await discussionRequest('/moderation', token)).items) })}>Dismiss report</button>
      </article>)}
    </div>}
  </section>
}
