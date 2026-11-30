import { Link } from 'react-router-dom'
import { getAdminDashboard } from '../api/admin'
import { useAuth } from '../state/auth'
import { useAdminLoad } from './useAdminLoad'

const labels: Record<string, string> = { activeCheckins: 'Active check-ins', checkinsToday: 'Check-ins today', upcomingPlans: 'Upcoming plans', totalUsers: 'Total users', newUsers: 'New users (7 days)', pendingReports: 'Pending reports', updatesToday: 'Updates today' }

export default function AdminDashboardPage() {
  const token = useAuth().token!
  const { data, error, loading } = useAdminLoad(() => getAdminDashboard(token), [token])
  return <section><header className="admin-heading"><p>Overview</p><h1>Administration dashboard</h1><span>Operational status without exposing individual student locations.</span></header>
    {loading && <p role="status">Loading dashboard…</p>}{error && <p className="admin-error" role="alert">{error}</p>}
    {data && <>
      <div className="admin-metrics">{Object.entries(data.metrics).map(([key, value]) => <article key={key}><strong>{value}</strong><span>{labels[key]}</span></article>)}</div>
      <div className="admin-grid"><section className="admin-panel"><h2>Most active rooms</h2><p className="admin-muted">Check-ins during the last 30 days.</p>{data.popularRooms.length ? <ol>{data.popularRooms.map(room => <li key={room.roomId}><span>{room.roomId}</span><strong>{room.checkins}</strong></li>)}</ol> : <p>No check-ins yet.</p>}</section>
      <section className="admin-panel"><h2>Schedule data</h2>{data.dataHealth ? <dl><div><dt>Term</dt><dd>{data.dataHealth.term}</dd></div><div><dt>Last scrape</dt><dd>{new Date(data.dataHealth.scrapedAt).toLocaleString()}</dd></div><div><dt>Status</dt><dd>{data.dataHealth.complete ? 'Complete' : 'Incomplete'}</dd></div><div><dt>Rooms</dt><dd>{data.dataHealth.databaseRooms} database / {data.dataHealth.totalRooms} scrape</dd></div></dl> : <p>Schedule summary is unavailable.</p>}<Link to="/admin/data">Review data health</Link></section></div>
    </>}
  </section>
}
