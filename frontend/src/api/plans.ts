// Calls to the backend's /api/plans routes (study sessions planned for later).
import { apiRequest, apiRequestJson } from './request'
import type { SessionWindow } from './checkins'

export type PlannedSession = { id: string; roomId: string; startsAt: string; endsAt: string }

export type NewPlan = {
  roomId: string
  date: string
  time: string
  durationMinutes: number
}

export function getPlanWindow(roomId: string, date: string, time: string) {
  const query = new URLSearchParams({ date, time })
  return apiRequestJson<SessionWindow>(
    `/api/plans/window/${encodeURIComponent(roomId)}?${query}`,
  )
}

export async function getPlannedCount(roomId: string, at: string) {
  const query = new URLSearchParams({ at })
  const reply = await apiRequestJson<{ count?: number }>(
    `/api/plans/room/${encodeURIComponent(roomId)}/count?${query}`,
  )
  return reply.count ?? 0
}

export function getMyPlans(token: string) {
  return apiRequestJson<PlannedSession[]>('/api/plans/mine', { token })
}

export async function createPlan(token: string, plan: NewPlan) {
  await apiRequest('/api/plans/mine', { method: 'POST', token, body: plan })
}

export async function cancelPlan(token: string, planId: string) {
  await apiRequest(`/api/plans/mine/${encodeURIComponent(planId)}`, {
    method: 'DELETE',
    token,
  })
}
