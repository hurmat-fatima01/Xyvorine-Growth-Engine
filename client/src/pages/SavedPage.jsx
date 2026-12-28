import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { savedApi } from '../api/saved.js'
import PageHeader from '../components/PageHeader.jsx'
import DueDate from '../components/opportunities/DueDate.jsx'
import { MatchBadge } from '../components/opportunities/MatchBadge.jsx'
import OpportunityCard from '../components/opportunities/OpportunityCard.jsx'
import Alert from '../components/ui/Alert.jsx'
import Card from '../components/ui/Card.jsx'
import Pagination from '../components/ui/Pagination.jsx'
import ProgressMeter from '../components/ui/ProgressMeter.jsx'
import Spinner from '../components/ui/Spinner.jsx'
import { formatRelative } from '../lib/format.js'

const SORTS = [
  { value: 'deadline', label: 'Deadline' },
  { value: 'recent', label: 'Recently saved' },
]

function Status({ label, to, action, children }) {
  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">{label}</p>
        <Link
          to={to}
          className="shrink-0 text-xs font-semibold text-brand-600 hover:text-brand-700"
        >
          {action}
        </Link>
      </div>
      <div className="mt-1.5 text-sm">{children}</div>
    </div>
  )
}

function SavedProgress({ item }) {
  const { opportunity, fit, analysedAt, plan } = item
  const base = `/opportunities/${opportunity.id}`

  return (
    <div className="mt-4 grid gap-4 border-t border-slate-100 pt-4 sm:grid-cols-3">
      <Status label="Fit check" to={`${base}#fit`} action={fit ? 'View' : 'Check fit'}>
        {fit ? (
          <div className="flex flex-wrap items-center gap-2">
            <MatchBadge level={fit.level} />
            {fit.stale && <span className="text-xs text-amber-800">Profile changed since</span>}
          </div>
        ) : (
          <span className="text-slate-500">Not checked yet</span>
        )}
      </Status>

      <Status label="AI analysis" to={`${base}#analysis`} action={analysedAt ? 'Open' : 'Analyze'}>
        {analysedAt ? (
          <span className="text-slate-700">Generated {formatRelative(analysedAt)}</span>
        ) : (
          <span className="text-slate-500">Not generated yet</span>
        )}
      </Status>

      <Status label="Action plan" to={`${base}#plan`} action={plan ? 'Open' : 'Create'}>
        {plan?.total ? (
          <>
            <ProgressMeter value={plan.completed} max={plan.total} />
            {plan.next && (
              <p className="mt-1 truncate text-xs text-slate-600" title={plan.next.title}>
                Next: {plan.next.title}
                {plan.next.dueDate && (
                  <>
                    {' · '}
                    <DueDate task={plan.next} />
                  </>
                )}
              </p>
            )}
          </>
        ) : (
          <span className="text-slate-500">{plan ? 'No tasks yet' : 'No plan yet'}</span>
        )}
      </Status>
    </div>
  )
}

export default function SavedPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const sort = searchParams.get('sort') === 'recent' ? 'recent' : 'deadline'
  const page = Math.max(1, Number.parseInt(searchParams.get('page'), 10) || 1)
  const key = `${sort}:${page}`

  const [state, setState] = useState({ key: null, data: null, error: null })
  // Removed items stay on screen, dimmed, so the bookmark can undo the removal.
  const [removed, setRemoved] = useState(() => new Set())

  useEffect(() => {
    let active = true
    savedApi
      .list({ sort, page })
      .then((data) => active && setState({ key, data, error: null }))
      .catch((error) => active && setState({ key, data: null, error }))
    return () => {
      active = false
    }
  }, [key, sort, page])

  function update(changes) {
    const next = new URLSearchParams(searchParams)
    for (const [name, value] of Object.entries(changes)) {
      if (value) next.set(name, String(value))
      else next.delete(name)
    }
    setSearchParams(next)
  }

  function handleSavedChange(opportunityId, saved) {
    setRemoved((current) => {
      const next = new Set(current)
      if (saved) next.delete(opportunityId)
      else next.add(opportunityId)
      return next
    })
  }

  const loading = state.key !== key
  const { data, error } = state

  return (
    <>
      <PageHeader
        title="Saved opportunities"
        description="Listings you are tracking, with your fit check, analysis and action plan for each."
        actions={
          <label className="flex items-center gap-2 text-sm text-slate-600">
            Sort by
            <select
              value={sort}
              onChange={(event) =>
                update({ sort: event.target.value === 'recent' ? 'recent' : '', page: '' })
              }
              className="rounded-md border-0 py-1.5 pr-8 pl-3 text-sm text-slate-900 ring-1 ring-slate-300 ring-inset focus:ring-2 focus:ring-brand-600"
            >
              {SORTS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        }
      />

      {loading && (
        <div className="flex justify-center py-16">
          <Spinner className="size-6 text-brand-600" />
        </div>
      )}

      {!loading && error && <Alert tone="error">{error.message}</Alert>}

      {!loading && data && data.total === 0 && (
        <Card>
          <div className="py-6 text-center">
            <p className="text-sm font-medium text-slate-900">No saved opportunities yet</p>
            <p className="mt-1 text-sm text-slate-500">
              Use the bookmark on any listing to keep track of it here.
            </p>
            <Link
              to="/opportunities"
              className="mt-4 inline-flex rounded-md bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
            >
              Browse opportunities
            </Link>
          </div>
        </Card>
      )}

      {!loading && data && data.total > 0 && (
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            {data.total.toLocaleString()} saved {data.total === 1 ? 'listing' : 'listings'}
          </p>
          {data.items.map((item) => {
            const isRemoved = removed.has(item.opportunity.id)
            return (
              <OpportunityCard
                key={item.id}
                opportunity={{ ...item.opportunity, saved: !isRemoved }}
                onSavedChange={(saved) => handleSavedChange(item.opportunity.id, saved)}
                className={isRemoved ? 'opacity-60' : undefined}
              >
                {isRemoved ? (
                  <p className="mt-4 border-t border-slate-100 pt-4 text-sm text-slate-600">
                    Removed from saved. Use the bookmark to save it again.
                  </p>
                ) : (
                  <SavedProgress item={item} />
                )}
              </OpportunityCard>
            )
          })}
          <Pagination
            page={data.page}
            totalPages={data.totalPages}
            onChange={(next) => update({ page: next > 1 ? next : '' })}
          />
        </div>
      )}
    </>
  )
}
