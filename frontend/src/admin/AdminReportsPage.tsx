import { useState } from 'react'
import { getAdminReports, resolveAdminReport, type AdminReport } from '../api/admin'
import { useAuth } from '../state/auth'
import { useAdminLoad } from './useAdminLoad'

export default function AdminReportsPage() {
  const token = useAuth().token!
  const [status, setStatus] = useState('pending')
  const [page, setPage] = useState(1)
  const [reasons, setReasons] = useState<Record<string, string>>({})
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState('')
  const { data, setData, error, setError, loading } = useAdminLoad(() => getAdminReports(token, status, page), [token, status, page])
  async function resolve(report: AdminReport, resolution: 'dismissed' | 'post_removed') {
    const reason = reasons[report._id]?.trim()
    if (!reason) { setError('Enter a resolution reason before taking action.'); return }
    if (resolution === 'post_removed' && !window.confirm('Remove this post and resolve the report?')) return
    setBusy(report._id); setError(''); setNotice('')
    try { await resolveAdminReport(token, report._id, resolution, reason); setData(current => current ? { ...current, items: current.items.filter(item => item._id !== report._id), total: current.total - 1 } : current); setNotice('Report resolved and recorded in the audit log.') }
    catch (error) { setError(error instanceof Error ? error.message : 'Could not resolve report.') }
    finally { setBusy('') }
  }
  return <section><header className="admin-heading"><p>Safety</p><h1>Reports</h1><span>Review reported room updates and record why each decision was made.</span></header>
    <div className="admin-toolbar"><label>Status <select value={status} onChange={event => { setStatus(event.target.value); setPage(1) }}><option value="pending">Pending</option><option value="resolved">Resolved</option><option value="all">All</option></select></label></div>
    {notice && <p className="admin-notice" role="status">{notice}</p>}{error && <p className="admin-error" role="alert">{error}</p>}{loading && <p role="status">Loading reports…</p>}
    {data?.items.length === 0 && <p className="admin-empty">No reports match this filter.</p>}
    <div className="admin-list">{data?.items.map(report => { const post = report.post[0]; return <article key={report._id} className="admin-panel"><div className="admin-row"><strong>{post?.roomId ?? 'Post unavailable'}</strong><span className="admin-badge">{report.resolvedAt ? report.resolution?.replace('_', ' ') : 'Pending'}</span></div><p>{post?.text ?? 'The reported post is unavailable.'}</p><dl><div><dt>Report reason</dt><dd>{report.reason}</dd></div><div><dt>Reported</dt><dd>{new Date(report.createdAt).toLocaleString()}</dd></div>{post?.authorName && <div><dt>Author</dt><dd>{post.authorName}</dd></div>}</dl>{!report.resolvedAt && <div className="admin-actions"><label>Resolution reason<textarea value={reasons[report._id] ?? ''} maxLength={500} onChange={event => setReasons(current => ({ ...current, [report._id]: event.target.value }))} /></label><button disabled={busy === report._id} onClick={() => void resolve(report, 'dismissed')}>Dismiss report</button><button className="admin-danger" disabled={busy === report._id} onClick={() => void resolve(report, 'post_removed')}>Remove post</button></div>}{report.resolutionReason && <p><strong>Resolution:</strong> {report.resolutionReason}</p>}</article>})}</div>
    {data && <div className="admin-pagination"><button disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page}</span><button disabled={page * data.limit >= data.total} onClick={() => setPage(page + 1)}>Next</button></div>}
  </section>
}
