import { daysUntil } from '../../lib/format.js'
import Badge from '../ui/Badge.jsx'

export function TypeBadge({ type }) {
  return type === 'contract' ? (
    <Badge tone="violet">Contract</Badge>
  ) : (
    <Badge tone="brand">Grant</Badge>
  )
}

export function StatusBadge({ status, closeDate }) {
  const days = daysUntil(closeDate)
  if (status === 'forecasted') return <Badge tone="amber">Forecasted</Badge>
  if (status === 'closed' || (days !== null && days < 0)) return <Badge>Closed</Badge>
  return <Badge tone="green">Open</Badge>
}

export function DeadlineText({ closeDate, status }) {
  const days = daysUntil(closeDate)
  if (days === null) {
    return (
      <span className="text-slate-500">
        {status === 'forecasted' ? 'Deadline not yet announced' : 'No deadline listed'}
      </span>
    )
  }
  if (days < 0) {
    return (
      <span className="text-slate-500">
        {status === 'forecasted' ? 'Estimated date passed' : 'Closed'}
      </span>
    )
  }
  if (days === 0) return <span className="font-semibold text-red-700">Closes today</span>
  if (status === 'forecasted') {
    return <span className="text-slate-700">Estimated, {days} days away</span>
  }
  return (
    <span
      className={
        days <= 7 ? 'font-semibold text-red-700' : days <= 30 ? 'text-amber-700' : 'text-slate-700'
      }
    >
      {days === 1 ? 'Closes tomorrow' : `${days} days left`}
    </span>
  )
}
