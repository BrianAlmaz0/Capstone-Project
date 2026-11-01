// Calls to the backend's /api/checkins routes.
import { apiRequest, apiRequestJson } from './request'

export type Stay = { roomId: string; startedAt: string; endsAt: string }

export type SessionWindow = {
  startsAt?: string
  maxMinutes: number
  nextClass: { startTime: string } | null
  isClosed?: boolean
}

export function getCheckinCounts() {
  return apiRequestJson<Record<string, number>>('/api/checkins/counts')
}

// The backend replies with null when the student has no active stay
export async function getMyCheckin(token: string) {
  const stay = await apiRequest<Stay | null>('/api/checkins/mine', { token })
  return stay ?? null
}

export function getCheckinWindow(roomId: string) {
  return apiRequestJson<SessionWindow>(`/api/checkins/window/${encodeURIComponent(roomId)}`)
}

export async function saveCheckin(token: string, roomId: string, durationMinutes: number) {
  await apiRequest('/api/checkins/mine', {
    method: 'PUT',
    token,
    body: { roomId, durationMinutes },
  })
}

export async function leaveCheckin(token: string) {
  await apiRequest('/api/checkins/mine', { method: 'DELETE', token })
}
