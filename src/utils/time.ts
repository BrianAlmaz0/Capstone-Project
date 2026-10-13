export function formatClockTime(time: string): string {
  const match = /^(\d{2}):(\d{2})/.exec(time)

  if (!match) {
    return time
  }

  const hour = Number(match[1])
  const displayHour = hour % 12 || 12
  const period = hour < 12 ? 'AM' : 'PM'

  return `${displayHour}:${match[2]} ${period}`
}

export function formatDurationMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60)
  const remainder = minutes % 60
  const parts: string[] = []

  if (hours === 1) {
    parts.push('1 hour')
  } else if (hours > 1) {
    parts.push(`${hours} hours`)
  }

  if (remainder === 1) {
    parts.push('1 minute')
  } else if (remainder > 1) {
    parts.push(`${remainder} minutes`)
  }

  return parts.length > 0 ? parts.join(' ') : '0 minutes'
}
