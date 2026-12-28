const DAY_MS = 24 * 60 * 60 * 1000

const dateFormatter = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
})

const currencyFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
})

const relativeFormatter = new Intl.RelativeTimeFormat('en-US', { numeric: 'auto' })

export function formatDate(value) {
  return value ? dateFormatter.format(new Date(value)) : null
}

export function formatCurrency(value) {
  return typeof value === 'number' ? currencyFormatter.format(value) : null
}

// Deadlines are stored as calendar dates (UTC midnight), so compare against today's UTC date.
export function daysUntil(value) {
  if (!value) return null
  const now = new Date()
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  const target = new Date(value)
  const day = Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), target.getUTCDate())
  return Math.round((day - today) / DAY_MS)
}

export function formatRelative(value) {
  if (!value) return null
  const diffMinutes = Math.round((new Date(value).getTime() - Date.now()) / 60_000)
  if (Math.abs(diffMinutes) < 60) return relativeFormatter.format(diffMinutes, 'minute')
  const diffHours = Math.round(diffMinutes / 60)
  if (Math.abs(diffHours) < 48) return relativeFormatter.format(diffHours, 'hour')
  return relativeFormatter.format(Math.round(diffHours / 24), 'day')
}

export function formatFileSize(bytes) {
  if (!bytes) return null
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

const compactFormatter = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  maximumFractionDigits: 1,
})

const dateTimeFormatter = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
})

const dayFormatter = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
})

/** 1,284 below ten thousand, then 12.9K, 4.2M. */
export function formatCount(value) {
  if (typeof value !== 'number') return '—'
  return Math.abs(value) < 10_000 ? value.toLocaleString('en-US') : compactFormatter.format(value)
}

export function formatDateTime(value) {
  return value ? dateTimeFormatter.format(new Date(value)) : null
}

// "2026-12-28" is a UTC calendar day.
export function formatDay(day) {
  return dayFormatter.format(new Date(`${day}T00:00:00Z`))
}

export function formatDuration(ms) {
  if (typeof ms !== 'number') return '—'
  if (ms < 1000) return `${ms} ms`
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`
  return `${Math.round(ms / 60_000)} min`
}
