import { apiRequest, apiRequestJson } from './request'

export type Dashboard = {
  metrics: Record<'activeCheckins' | 'checkinsToday' | 'upcomingPlans' | 'totalUsers' | 'newUsers' | 'pendingReports' | 'updatesToday', number>
  popularRooms: { roomId: string; checkins: number }[]
  dataHealth: null | { term: string; scrapedAt: string; complete: boolean; failedSubjects: number; totalRooms: number; databaseRooms: number }
}

export type AdminReport = {
  _id: string
  postId: string
  reason: string
  createdAt: string
  resolvedAt: string | null
  resolution?: 'dismissed' | 'post_removed'
  resolutionReason?: string
  post: { text: string; roomId: string; category: string; authorName: string; deletedAt: string | null }[]
}

export type AdminUser = {
  _id: string
  name: string
  email: string
  role: 'student' | 'admin'
  status: 'active' | 'suspended'
  isVerified: boolean
  createdAt: string
  suspensionReason?: string | null
  activity?: { checkins: number; plans: number; updates: number; reports: number }
}

export type Page<T> = { items: T[]; total: number; page: number; limit: number }

function query(params: Record<string, string | number | undefined>) {
  const value = new URLSearchParams()
  Object.entries(params).forEach(([key, item]) => item !== undefined && value.set(key, String(item)))
  return value.toString()
}

export const getAdminDashboard = (token: string) => apiRequestJson<Dashboard>('/api/admin/dashboard', { token })
export const getAdminReports = (token: string, status = 'pending', page = 1) =>
  apiRequestJson<Page<AdminReport>>(`/api/admin/reports?${query({ status, page })}`, { token })
export const resolveAdminReport = async (token: string, id: string, resolution: 'dismissed' | 'post_removed', reason: string) => {
  await apiRequest(`/api/admin/reports/${encodeURIComponent(id)}`, { method: 'PATCH', token, body: { resolution, reason } })
}
export const getAdminUsers = (token: string, params: { search?: string; status?: string; verified?: string; page?: number }) =>
  apiRequestJson<Page<AdminUser>>(`/api/admin/users?${query(params)}`, { token })
export const getAdminUser = (token: string, id: string) => apiRequestJson<AdminUser>(`/api/admin/users/${encodeURIComponent(id)}`, { token })
export const setAdminUserStatus = async (token: string, id: string, status: 'active' | 'suspended', reason: string) => {
  await apiRequest(`/api/admin/users/${encodeURIComponent(id)}/status`, { method: 'PATCH', token, body: { status, reason } })
}
export const setAdminUserRole = async (token: string, id: string, role: 'student' | 'admin', reason: string) => {
  await apiRequest(`/api/admin/users/${encodeURIComponent(id)}/role`, { method: 'PATCH', token, body: { role, reason } })
}

export type Analytics = { days: number; dailyCheckins: { date: string; count: number }[]; popularRooms: { roomId: string; count: number }[]; averageDurationMinutes: number; earlyDepartureRate: number; updates: number; reports: number; registrations: number }
export const getAdminAnalytics = (token: string, days: number) => apiRequestJson<Analytics>(`/api/admin/analytics?days=${days}`, { token })

export type DataHealth = { summary: null | Record<string, unknown>; database: { rooms: number; sections: number }; warnings: string[] }
export const getAdminDataHealth = (token: string) => apiRequestJson<DataHealth>('/api/admin/data-health', { token })

export type AuditItem = { _id: string; adminEmail: string | null; action: string; targetType: string; targetId: string; reason: string | null; createdAt: string }
export const getAdminAudit = (token: string, page = 1) => apiRequestJson<Page<AuditItem>>(`/api/admin/audit-log?page=${page}`, { token })
