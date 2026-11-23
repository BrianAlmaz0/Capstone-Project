import { useState } from 'react'
import { getAdminAnalytics } from '../api/admin'
import { useAuth } from '../state/auth'
import { useAdminLoad } from './useAdminLoad'

export default function AdminAnalyticsPage() {
  const token = useAuth().token!; const [days, setDays] = useState(30)
  const { data, error, loading } = useAdminLoad(() => getAdminAnalytics(token, days), [token, days])
  const max = Math.max(...(data?.dailyCheckins.map(day => day.count) ?? [1]), 1)
  return <section><header className="admin-heading"><p>Usage</p><h1>Analytics</h1><span>Aggregate activity only; individual student location histories are not shown.</span></header>
    <div className="admin-toolbar"><label>Range <select value={days} onChange={event => setDays(Number(event.target.value))}><option value={7}>7 days</option><option value={30}>30 days</option><option value={90}>90 days</option></select></label></div>
    {loading && <p role="status">Loading analytics…</p>}{error && <p className="admin-error" role="alert">{error}</p>}{data && <><div className="admin-metrics"><article><strong>{data.averageDurationMinutes}</strong><span>Average minutes</span></article><article><strong>{Math.round(data.earlyDepartureRate * 100)}%</strong><span>Early departures</span></article><article><strong>{data.updates}</strong><span>Room updates</span></article><article><strong>{data.reports}</strong><span>Reports</span></article><article><strong>{data.registrations}</strong><span>Registrations</span></article></div>
      <div className="admin-grid"><section className="admin-panel"><h2>Check-ins by day</h2>{data.dailyCheckins.length ? <div className="admin-bars">{data.dailyCheckins.map(day => <div key={day.date}><span>{day.date.slice(5)}</span><div><i style={{ width: `${day.count / max * 100}%` }} /></div><strong>{day.count}</strong></div>)}</div> : <p>No check-ins in this range.</p>}</section><section className="admin-panel"><h2>Most-used rooms</h2><ol>{data.popularRooms.map(room => <li key={room.roomId}><span>{room.roomId}</span><strong>{room.count}</strong></li>)}</ol></section></div></>}
  </section>
}
