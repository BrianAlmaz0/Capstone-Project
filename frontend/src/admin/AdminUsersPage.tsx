import { useState, type FormEvent } from 'react'
import { getAdminUser, getAdminUsers, setAdminUserRole, setAdminUserStatus, type AdminUser } from '../api/admin'
import { useAuth } from '../state/auth'
import { useAdminLoad } from './useAdminLoad'

export default function AdminUsersPage() {
  const { token, user: signedIn } = useAuth(); const adminToken = token!
  const [searchInput, setSearchInput] = useState(''); const [search, setSearch] = useState('')
  const [status, setStatus] = useState(''); const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<AdminUser | null>(null); const [reason, setReason] = useState('')
  const [notice, setNotice] = useState(''); const [busy, setBusy] = useState(false)
  const { data, setData, error, setError, loading } = useAdminLoad(() => getAdminUsers(adminToken, { search, status: status || undefined, page }), [adminToken, search, status, page])
  function submit(event: FormEvent) { event.preventDefault(); setSearch(searchInput.trim()); setPage(1) }
  async function open(user: AdminUser) { setError(''); try { setSelected(await getAdminUser(adminToken, user._id)); setReason('') } catch (error) { setError(error instanceof Error ? error.message : 'Could not load user.') } }
  async function change(kind: 'status' | 'role') {
    if (!selected || !reason.trim()) { setError('Enter a reason before changing this account.'); return }
    const nextStatus = selected.status === 'suspended' ? 'active' : 'suspended'; const nextRole = selected.role === 'admin' ? 'student' : 'admin'
    if (!window.confirm(`Change this account's ${kind}?`)) return
    setBusy(true); setError(''); setNotice('')
    try { if (kind === 'status') await setAdminUserStatus(adminToken, selected._id, nextStatus, reason); else await setAdminUserRole(adminToken, selected._id, nextRole, reason); const refreshed = await getAdminUser(adminToken, selected._id); setSelected(refreshed); setData(current => current ? { ...current, items: current.items.map(item => item._id === refreshed._id ? refreshed : item) } : current); setReason(''); setNotice('Account updated and the action was audited.') }
    catch (error) { setError(error instanceof Error ? error.message : 'Could not update user.') } finally { setBusy(false) }
  }
  return <section><header className="admin-heading"><p>Accounts</p><h1>Users</h1><span>Search accounts, review high-level activity, and manage access.</span></header>
    <form className="admin-toolbar" onSubmit={submit}><label>Search <input value={searchInput} onChange={event => setSearchInput(event.target.value)} placeholder="Name or CUNY email" /></label><label>Status <select value={status} onChange={event => { setStatus(event.target.value); setPage(1) }}><option value="">All</option><option value="active">Active</option><option value="suspended">Suspended</option></select></label><button>Search</button></form>
    {notice && <p className="admin-notice" role="status">{notice}</p>}{error && <p className="admin-error" role="alert">{error}</p>}{loading && <p role="status">Loading users…</p>}
    <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Verified</th><th></th></tr></thead><tbody>{data?.items.map(user => <tr key={user._id}><td>{user.name}</td><td>{user.email}</td><td>{user.role}</td><td>{user.status}</td><td>{user.isVerified ? 'Yes' : 'No'}</td><td><button onClick={() => void open(user)}>Review</button></td></tr>)}</tbody></table></div>
    {data && <div className="admin-pagination"><button disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button><span>{data.total} users · page {page}</span><button disabled={page * data.limit >= data.total} onClick={() => setPage(page + 1)}>Next</button></div>}
    {selected && <section className="admin-panel admin-user-detail" aria-labelledby="user-detail-title"><div className="admin-row"><h2 id="user-detail-title">{selected.name}</h2><button onClick={() => setSelected(null)}>Close</button></div><p>{selected.email}</p><dl><div><dt>Role</dt><dd>{selected.role}</dd></div><div><dt>Status</dt><dd>{selected.status}</dd></div><div><dt>Created</dt><dd>{new Date(selected.createdAt).toLocaleString()}</dd></div>{selected.activity && <><div><dt>Check-ins</dt><dd>{selected.activity.checkins}</dd></div><div><dt>Plans</dt><dd>{selected.activity.plans}</dd></div><div><dt>Updates</dt><dd>{selected.activity.updates}</dd></div></>}</dl><label>Required reason<textarea value={reason} maxLength={500} onChange={event => setReason(event.target.value)} /></label><div className="admin-actions"><button disabled={busy || selected._id === signedIn?._id} onClick={() => void change('status')}>{selected.status === 'suspended' ? 'Restore account' : 'Suspend account'}</button><button disabled={busy || selected._id === signedIn?._id} onClick={() => void change('role')}>{selected.role === 'admin' ? 'Make student' : 'Make administrator'}</button></div>{selected._id === signedIn?._id && <p className="admin-muted">You cannot change your own access from this page.</p>}</section>}
  </section>
}
