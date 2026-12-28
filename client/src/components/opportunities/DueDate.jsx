import { daysUntil, formatDate } from '../../lib/format.js'

export default function DueDate({ task }) {
  if (!task.dueDate) return null
  const date = formatDate(task.dueDate)
  if (task.completedAt) return <span className="text-slate-500">Due {date}</span>
  const days = daysUntil(task.dueDate)
  if (days < 0) return <span className="font-medium text-red-700">Overdue · {date}</span>
  if (days === 0) return <span className="font-medium text-amber-800">Due today</span>
  if (days <= 7) {
    return (
      <span className="font-medium text-amber-800">
        Due {date} · in {days} {days === 1 ? 'day' : 'days'}
      </span>
    )
  }
  return <span className="text-slate-600">Due {date}</span>
}
