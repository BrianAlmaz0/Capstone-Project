import { useState } from 'react'
import { getAdminAudit } from '../api/admin'
import { useAuth } from '../state/auth'
import { useAdminLoad } from './useAdminLoad'

export default function AdminAuditLogPage() {
  const token = useAuth().token!; const [page, setPage] = useState(1)
  const { data, error, loading } = useAdminLoad(() => getAdminAudit(token, page), [token, page])
  return <section><header className="admin-heading"><p>Accountability</p><h1>Audit log</h1><span>An append-only record of administrative changes.</span></header>
    {loading && <p role="status">Loading audit log…</p>}{error && <p className="admin-error" role="alert">{error}</p>}
    <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Time</th><th>Administrator</th><th>Action</th><th>Target</th><th>Reason</th></tr></thead><tbody>{data?.items.map(item => <tr key={item._id}><td>{new Date(item.createdAt).toLocaleString()}</td><td>{item.adminEmail ?? 'System CLI'}</td><td>{item.action.replaceAll('.', ' ')}</td><td>{item.targetType}: {item.targetId}</td><td>{item.reason ?? '—'}</td></tr>)}</tbody></table></div>
    {data?.items.length === 0 && <p className="admin-empty">No administrative actions have been recorded.</p>}{data && <div className="admin-pagination"><button disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button><span>{data.total} actions · page {page}</span><button disabled={page * data.limit >= data.total} onClick={() => setPage(page + 1)}>Next</button></div>}
  </section>
}
