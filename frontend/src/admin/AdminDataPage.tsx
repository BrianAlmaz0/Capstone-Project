import { getAdminDataHealth } from '../api/admin'
import { useAuth } from '../state/auth'
import { useAdminLoad } from './useAdminLoad'

export default function AdminDataPage() {
  const token = useAuth().token!; const { data, error, loading } = useAdminLoad(() => getAdminDataHealth(token), [token])
  const summary = data?.summary
  return <section><header className="admin-heading"><p>Operations</p><h1>Schedule data</h1><span>This first version is read-only to protect the availability engine’s source of truth.</span></header>
    {loading && <p role="status">Checking schedule data…</p>}{error && <p className="admin-error" role="alert">{error}</p>}{data && <><section className="admin-panel"><h2>Health checks</h2>{data.warnings.length ? <ul className="admin-warnings">{data.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul> : <p className="admin-notice">No data-health warnings.</p>}</section><div className="admin-grid"><section className="admin-panel"><h2>Scraper dataset</h2>{summary ? <dl>{[['Term', summary.term], ['Scraped', summary.scrapedAt ? new Date(String(summary.scrapedAt)).toLocaleString() : 'Unknown'], ['Complete', summary.complete ? 'Yes' : 'No'], ['Subjects', summary.totalSubjectsSuccessful], ['Sections', summary.totalSectionsParsed], ['Rooms', summary.totalRooms]].map(([label, value]) => <div key={String(label)}><dt>{String(label)}</dt><dd>{String(value ?? '—')}</dd></div>)}</dl> : <p>Scrape summary unavailable.</p>}</section><section className="admin-panel"><h2>MongoDB</h2><dl><div><dt>Rooms</dt><dd>{data.database.rooms}</dd></div><div><dt>Sections</dt><dd>{data.database.sections}</dd></div></dl></section></div></>}
  </section>
}
