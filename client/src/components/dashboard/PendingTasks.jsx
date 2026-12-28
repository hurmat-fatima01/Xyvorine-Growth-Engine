import { useState } from 'react'
import { Link } from 'react-router'
import { tasksApi } from '../../api/opportunities.js'
import { cn } from '../../lib/cn.js'
import DueDate from '../opportunities/DueDate.jsx'
import Card from '../ui/Card.jsx'
import EmptyState from './EmptyState.jsx'

function PendingTask({ task, onCompleted }) {
  const [done, setDone] = useState(false)
  const [error, setError] = useState(null)

  async function complete(checked) {
    setDone(checked)
    setError(null)
    try {
      await tasksApi.update(task.id, { completed: checked })
      onCompleted()
    } catch (err) {
      setDone(!checked)
      setError(err.message)
    }
  }

  return (
    <li className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
      <input
        type="checkbox"
        checked={done}
        onChange={(event) => complete(event.target.checked)}
        aria-label={`Mark "${task.title}" as done`}
        className="mt-0.5 size-4 shrink-0 rounded border-slate-300 text-brand-600 focus:ring-brand-600"
      />
      <div className="min-w-0 text-sm">
        <p className={cn('font-medium text-slate-900', done && 'text-slate-500 line-through')}>
          {task.title}
        </p>
        <Link
          to={`/opportunities/${task.opportunity.id}#plan`}
          className="block truncate text-xs text-slate-500 hover:text-brand-700"
          title={task.opportunity.title}
        >
          {task.opportunity.title}
        </Link>
        <p className="text-xs">
          {task.dueDate ? (
            <DueDate task={task} />
          ) : (
            <span className="text-slate-500">No due date</span>
          )}
        </p>
        {error && (
          <p role="alert" className="text-xs text-red-700">
            {error}
          </p>
        )}
      </div>
    </li>
  )
}

export default function PendingTasks({ tasks, onChanged }) {
  const more = tasks.total - tasks.items.length
  return (
    <Card
      id="tasks"
      title="Pending tasks"
      description="From your action plans, soonest due first."
      className="scroll-mt-6"
    >
      {tasks.items.length ? (
        <>
          <ul className="divide-y divide-slate-100">
            {tasks.items.map((task) => (
              <PendingTask key={task.id} task={task} onCompleted={onChanged} />
            ))}
          </ul>
          {more > 0 && (
            <p className="mt-3 text-xs text-slate-500">
              {more} more {more === 1 ? 'task' : 'tasks'} in your action plans.
            </p>
          )}
        </>
      ) : (
        <EmptyState>No pending tasks. Tasks from your action plans will appear here.</EmptyState>
      )}
    </Card>
  )
}
