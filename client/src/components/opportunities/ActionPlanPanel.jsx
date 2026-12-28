import { useEffect, useMemo, useState } from 'react'
import { opportunitiesApi, tasksApi } from '../../api/opportunities.js'
import { cn } from '../../lib/cn.js'
import { daysUntil, formatDate, formatRelative } from '../../lib/format.js'
import { sourceMap } from '../../lib/sources.js'
import Alert from '../ui/Alert.jsx'
import Badge from '../ui/Badge.jsx'
import Button from '../ui/Button.jsx'
import Card from '../ui/Card.jsx'
import Spinner from '../ui/Spinner.jsx'
import { Citations } from './Citations.jsx'

const CATEGORY_LABELS = {
  eligibility: 'Eligibility',
  registration: 'Registration',
  documents: 'Documents',
  preparation: 'Preparation',
  submission: 'Submission',
}

const inputClass =
  'block w-full rounded-md border-0 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs ring-1 ring-slate-300 ring-inset placeholder:text-slate-400 focus:ring-2 focus:ring-brand-600 focus:ring-inset focus:outline-none'

const toDateInput = (value) => (value ? value.slice(0, 10) : '')

function DueDate({ task }) {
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

function TaskEditor({ task, onSave, onCancel }) {
  const [title, setTitle] = useState(task.title)
  const [details, setDetails] = useState(task.details ?? '')
  const [dueDate, setDueDate] = useState(toDateInput(task.dueDate))
  const [saving, setSaving] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    setSaving(true)
    const saved = await onSave({
      title: title.trim(),
      details: details.trim(),
      dueDate: dueDate || null,
    })
    if (!saved) setSaving(false)
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <label className="block">
        <span className="sr-only">Task</span>
        <input
          className={inputClass}
          value={title}
          maxLength={200}
          required
          onChange={(event) => setTitle(event.target.value)}
        />
      </label>
      <label className="block">
        <span className="sr-only">Details</span>
        <textarea
          className={inputClass}
          rows={3}
          maxLength={2000}
          placeholder="Details (optional)"
          value={details}
          onChange={(event) => setDetails(event.target.value)}
        />
      </label>
      <div className="flex flex-wrap items-end gap-3">
        <label className="block text-xs font-medium text-slate-600">
          Due date
          <input
            type="date"
            className={cn(inputClass, 'mt-1 w-44')}
            value={dueDate}
            onChange={(event) => setDueDate(event.target.value)}
          />
        </label>
        <div className="ml-auto flex gap-2">
          <Button variant="ghost" onClick={onCancel} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" loading={saving} disabled={!title.trim()}>
            Save
          </Button>
        </div>
      </div>
    </form>
  )
}

function TaskItem({ task, sources, onUpdate, onDelete }) {
  const [editing, setEditing] = useState(false)
  const done = Boolean(task.completedAt)

  if (editing) {
    return (
      <li className="py-4">
        <TaskEditor
          task={task}
          onCancel={() => setEditing(false)}
          onSave={async (changes) => {
            const saved = await onUpdate(task, changes)
            if (saved) setEditing(false)
            return saved
          }}
        />
      </li>
    )
  }

  return (
    <li className="group flex items-start gap-3 py-4">
      <input
        type="checkbox"
        checked={done}
        onChange={() => onUpdate(task, { completed: !done })}
        aria-label={done ? `Mark "${task.title}" as not done` : `Mark "${task.title}" as done`}
        className="mt-0.5 size-4 shrink-0 rounded border-slate-300 text-brand-600 focus:ring-brand-600"
      />
      <div className="min-w-0 flex-1">
        <p
          className={cn(
            'text-sm font-medium',
            done ? 'text-slate-400 line-through' : 'text-slate-900',
          )}
        >
          {task.title}
          <Citations ids={task.sources} sources={sources} />
        </p>
        {task.details && !done && (
          <p className="mt-1 text-sm whitespace-pre-line text-slate-600">{task.details}</p>
        )}
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          {task.category && <Badge>{CATEGORY_LABELS[task.category] ?? task.category}</Badge>}
          {task.origin === 'user' && <span className="text-slate-500">Added by you</span>}
          <DueDate task={task} />
        </div>
      </div>
      <div className="flex shrink-0 gap-1 opacity-100 transition-opacity sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="rounded px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100"
        >
          Edit
        </button>
        <button
          type="button"
          onClick={() => onDelete(task)}
          className="rounded px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
        >
          Delete
        </button>
      </div>
    </li>
  )
}

function AddTaskForm({ onAdd }) {
  const [title, setTitle] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [saving, setSaving] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    if (!title.trim()) return
    setSaving(true)
    const added = await onAdd({ title: title.trim(), ...(dueDate && { dueDate }) })
    setSaving(false)
    if (added) {
      setTitle('')
      setDueDate('')
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-2 sm:flex-row">
      <label className="block flex-1">
        <span className="sr-only">New task</span>
        <input
          className={inputClass}
          placeholder="Add a task"
          value={title}
          maxLength={200}
          onChange={(event) => setTitle(event.target.value)}
        />
      </label>
      <label className="block">
        <span className="sr-only">Due date</span>
        <input
          type="date"
          className={cn(inputClass, 'sm:w-44')}
          value={dueDate}
          onChange={(event) => setDueDate(event.target.value)}
        />
      </label>
      <Button type="submit" variant="secondary" loading={saving} disabled={!title.trim()}>
        Add
      </Button>
    </form>
  )
}

export default function ActionPlanPanel({ opportunityId }) {
  const [state, setState] = useState({ phase: 'loading', plan: null, tasks: [], error: null })

  useEffect(() => {
    let active = true
    opportunitiesApi
      .plan(opportunityId)
      .then(({ plan, tasks }) => active && setState({ phase: 'idle', plan, tasks, error: null }))
      .catch((error) => active && setState({ phase: 'idle', plan: null, tasks: [], error }))
    return () => {
      active = false
    }
  }, [opportunityId])

  const { phase, plan, tasks, error } = state
  const generating = phase === 'generating'
  const sources = useMemo(() => sourceMap(plan?.sources), [plan?.sources])
  const doneCount = tasks.filter((task) => task.completedAt).length

  const setError = (err) => setState((current) => ({ ...current, error: err }))
  const replaceTask = (task) =>
    setState((current) => ({
      ...current,
      tasks: current.tasks.map((item) => (item.id === task.id ? task : item)),
    }))

  async function generate() {
    setState((current) => ({ ...current, phase: 'generating', error: null }))
    try {
      const result = await opportunitiesApi.createPlan(opportunityId)
      setState({ phase: 'idle', plan: result.plan, tasks: result.tasks, error: null })
    } catch (err) {
      setState((current) => ({ ...current, phase: 'idle', error: err }))
    }
  }

  async function removePlan() {
    if (!window.confirm('Delete this action plan and all of its tasks?')) return
    try {
      await opportunitiesApi.deletePlan(opportunityId)
      setState({ phase: 'idle', plan: null, tasks: [], error: null })
    } catch (err) {
      setError(err)
    }
  }

  async function updateTask(task, changes) {
    // Completion toggles apply immediately and roll back if the request fails.
    if ('completed' in changes) {
      replaceTask({ ...task, completedAt: changes.completed ? new Date().toISOString() : null })
    }
    try {
      replaceTask(await tasksApi.update(task.id, changes))
      setError(null)
      return true
    } catch (err) {
      replaceTask(task)
      setError(err)
      return false
    }
  }

  async function deleteTask(task) {
    try {
      await tasksApi.remove(task.id)
      setState((current) => ({
        ...current,
        error: null,
        tasks: current.tasks.filter((item) => item.id !== task.id),
      }))
    } catch (err) {
      setError(err)
    }
  }

  async function addTask(task) {
    try {
      const created = await opportunitiesApi.addTask(opportunityId, task)
      setState((current) => ({
        ...current,
        error: null,
        plan: current.plan ?? { id: created.plan, sources: [] },
        tasks: [...current.tasks, created],
      }))
      return true
    } catch (err) {
      setError(err)
      return false
    }
  }

  const hasTasks = tasks.length > 0
  const hasAiPlan = Boolean(plan?.generatedAt)

  return (
    <Card
      title="Action plan"
      description="The steps to get from this listing to a submitted application."
      actions={
        (hasTasks || plan) && (
          <div className="flex shrink-0 gap-2">
            <Button variant="secondary" loading={generating} onClick={generate}>
              {hasAiPlan ? 'Regenerate' : 'Suggest tasks'}
            </Button>
            <Button variant="ghost" onClick={removePlan} disabled={generating}>
              Delete
            </Button>
          </div>
        )
      }
    >
      {error && (
        <Alert tone="error" className="mb-4">
          {error.message}
        </Alert>
      )}

      {phase === 'loading' && (
        <div className="flex justify-center py-6">
          <Spinner className="size-5 text-brand-600" />
        </div>
      )}

      {generating && (
        <div className="mb-4 flex items-center gap-3 rounded-md bg-brand-50 px-4 py-3 text-sm text-brand-900">
          <Spinner className="size-4 shrink-0" />
          Building tasks from the listing and its documents. The first AI request for an opportunity
          reads its documents and can take a minute or two.
        </div>
      )}

      {phase !== 'loading' && !hasTasks && !generating && (
        <div className="mb-5 flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-slate-600">
            Get a checklist of registrations, documents and submission steps, with due dates counted
            back from the deadline. You can edit every task or add your own.
          </p>
          <Button className="shrink-0" onClick={generate}>
            Create action plan
          </Button>
        </div>
      )}

      {hasTasks && (
        <>
          <div className="mb-1 flex items-center gap-3">
            <div
              className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100"
              role="progressbar"
              aria-label="Tasks completed"
              aria-valuemin={0}
              aria-valuemax={tasks.length}
              aria-valuenow={doneCount}
            >
              <div
                className="h-full rounded-full bg-emerald-500 transition-all"
                style={{ width: `${(doneCount / tasks.length) * 100}%` }}
              />
            </div>
            <span className="text-xs text-slate-600">
              {doneCount} of {tasks.length} done
            </span>
          </div>
          <ul className="mb-4 divide-y divide-slate-100">
            {tasks.map((task) => (
              <TaskItem
                key={task.id}
                task={task}
                sources={sources}
                onUpdate={updateTask}
                onDelete={deleteTask}
              />
            ))}
          </ul>
        </>
      )}

      {phase !== 'loading' && <AddTaskForm onAdd={addTask} />}

      {hasAiPlan && (
        <p className="mt-5 border-t border-slate-100 pt-4 text-xs text-slate-500">
          Tasks suggested {formatRelative(plan.generatedAt)}. Regenerating keeps tasks you have
          completed or added yourself. Check the official listing for the exact steps and dates.
        </p>
      )}
    </Card>
  )
}
