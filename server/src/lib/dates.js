function utcDate(year, month, day) {
  const date = new Date(Date.UTC(year, month - 1, day))
  return Number.isNaN(date.getTime()) ? undefined : date
}

// "04/05/2027"
export function parseUsDate(value) {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value ?? '')
  return match ? utcDate(Number(match[3]), Number(match[1]), Number(match[2])) : undefined
}

// "2027-04-05-00-00-00" or "2027-04-05"
export function parseDashedDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value ?? '')
  return match ? utcDate(Number(match[1]), Number(match[2]), Number(match[3])) : undefined
}

export function parseIsoDate(value) {
  if (!value) return undefined
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? undefined : date
}

export function formatUsDate(date) {
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0')
  const dd = String(date.getUTCDate()).padStart(2, '0')
  return `${mm}/${dd}/${date.getUTCFullYear()}`
}

export function startOfTodayUtc() {
  const now = new Date()
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
}

export const DAY_MS = 24 * 60 * 60 * 1000
