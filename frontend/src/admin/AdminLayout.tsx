import { NavLink, Outlet } from 'react-router-dom'
import AppLayout from '../components/AppLayout'
import '../styles/admin.css'

const links = [
  ['/admin', 'Dashboard'], ['/admin/reports', 'Reports'], ['/admin/users', 'Users'],
  ['/admin/analytics', 'Analytics'], ['/admin/data', 'Schedule data'], ['/admin/audit-log', 'Audit log'],
] as const

export default function AdminLayout() {
  return <AppLayout><div className="admin-shell">
    <aside className="admin-sidebar">
      <p className="admin-sidebar__label">Administration</p>
      <nav aria-label="Administration">
        {links.map(([to, label]) => <NavLink key={to} to={to} end={to === '/admin'}>{label}</NavLink>)}
      </nav>
    </aside>
    <div className="admin-content"><Outlet /></div>
  </div></AppLayout>
}
