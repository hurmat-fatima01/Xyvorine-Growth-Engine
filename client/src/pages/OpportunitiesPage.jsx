import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { opportunitiesApi } from '../api/opportunities.js'
import OpportunityCard from '../components/opportunities/OpportunityCard.jsx'
import PageHeader from '../components/PageHeader.jsx'
import Alert from '../components/ui/Alert.jsx'
import Button from '../components/ui/Button.jsx'
import { SelectField, TextField } from '../components/ui/Field.jsx'
import Pagination from '../components/ui/Pagination.jsx'
import Spinner from '../components/ui/Spinner.jsx'
import { formatRelative } from '../lib/format.js'

const FILTER_KEYS = [
  'q',
  'type',
  'status',
  'agency',
  'naics',
  'state',
  'closingWithinDays',
  'forProfile',
  'sort',
  'page',
]

const TYPE_OPTIONS = [
  { value: '', label: 'All types' },
  { value: 'grant', label: 'Grants' },
  { value: 'contract', label: 'Contracts' },
]

const STATUS_OPTIONS = [
  { value: 'active', label: 'Open and forecasted' },
  { value: 'open', label: 'Open' },
  { value: 'forecasted', label: 'Forecasted' },
  { value: 'closed', label: 'Closed' },
]

const CLOSING_OPTIONS = [
  { value: '', label: 'Any time' },
  { value: '7', label: 'Within 7 days' },
  { value: '30', label: 'Within 30 days' },
  { value: '90', label: 'Within 90 days' },
]

const SORT_OPTIONS = [
  { value: '', label: 'Best match' },
  { value: 'deadline', label: 'Closing soonest' },
  { value: 'newest', label: 'Newest' },
]

function rankingNote(data, forProfile) {
  if (data.searchMode === 'semantic') {
    return 'Ranked by how closely each listing fits your business profile. Match levels are guidance, not an eligibility decision.'
  }
  if (forProfile && data.searchMode === 'keyword') {
    return 'Ranked using keywords from your business profile. Match levels are guidance, not an eligibility decision.'
  }
  if (data.searchMode === 'hybrid') {
    return 'Includes listings that match the meaning of your search, not only its exact words.'
  }
  return null
}

function readFilters(searchParams) {
  return Object.fromEntries(FILTER_KEYS.map((key) => [key, searchParams.get(key) ?? '']))
}

function toApiParams(filters) {
  return Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== ''))
}

function DataSources({ sources }) {
  if (!sources?.length) return null
  return (
    <p className="text-xs text-slate-500">
      {sources
        .map((source) =>
          !source.configured
            ? `${source.label}: not connected`
            : source.lastSyncedAt
              ? `${source.label}: updated ${formatRelative(source.lastSyncedAt)}`
              : `${source.label}: first update pending`,
        )
        .join(' · ')}
    </p>
  )
}

export default function OpportunitiesPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const filters = useMemo(() => readFilters(searchParams), [searchParams])
  const requestKey = searchParams.toString()
  const [facets, setFacets] = useState(null)
  // Results remember which request produced them, so loading is derived instead of stored.
  const [result, setResult] = useState({ key: null, data: null, error: null })
  const loading = result.key !== requestKey

  useEffect(() => {
    opportunitiesApi
      .facets()
      .then(setFacets)
      .catch(() => setFacets(null))
  }, [])

  useEffect(() => {
    let active = true
    opportunitiesApi
      .search(toApiParams(filters))
      .then((data) => active && setResult({ key: requestKey, data, error: null }))
      .catch(
        (error) => active && setResult((previous) => ({ ...previous, key: requestKey, error })),
      )
    return () => {
      active = false
    }
  }, [filters, requestKey])

  function updateFilters(changes) {
    const next = { ...filters, page: '', ...changes }
    setSearchParams(toApiParams(next))
  }

  function handleSearch(event) {
    event.preventDefault()
    const query = new FormData(event.currentTarget).get('q') ?? ''
    updateFilters({ q: String(query).trim() })
  }

  const agencyOptions = [
    { value: '', label: 'All agencies' },
    ...(facets?.agencies ?? []).map(({ name, count }) => ({
      value: name,
      label: `${name} (${count})`,
    })),
  ]
  const hasFilters = FILTER_KEYS.some((key) => key !== 'page' && filters[key])
  const { data, error } = result

  return (
    <>
      <PageHeader
        title="Opportunities"
        description="Federal contracts and grants from official government sources."
        actions={<DataSources sources={facets?.sources} />}
      />

      <form onSubmit={handleSearch} className="mb-6 flex gap-3" role="search">
        <label htmlFor="search" className="sr-only">
          Search opportunities
        </label>
        <input
          id="search"
          name="q"
          type="search"
          key={filters.q}
          defaultValue={filters.q}
          placeholder="Describe what you are looking for, e.g. cybersecurity training for rural hospitals"
          className="block w-full rounded-md border-0 bg-white px-3 py-2.5 text-sm text-slate-900 shadow-xs ring-1 ring-slate-300 ring-inset placeholder:text-slate-400 focus:ring-2 focus:ring-brand-600 focus:outline-none"
        />
        <Button type="submit">Search</Button>
      </form>

      <div className="grid gap-8 lg:grid-cols-[16rem_1fr]">
        <aside className="space-y-5" aria-label="Filters">
          <label className="flex items-start gap-3 rounded-lg bg-white p-4 shadow-xs ring-1 ring-slate-200">
            <input
              type="checkbox"
              checked={filters.forProfile === 'true'}
              onChange={(event) =>
                updateFilters({ forProfile: event.target.checked ? 'true' : '' })
              }
              className="mt-0.5 size-4 rounded border-slate-300 text-brand-600 focus:ring-brand-600"
            />
            <span>
              <span className="block text-sm font-medium text-slate-900">Match my business</span>
              <span className="block text-xs text-slate-500">
                Rank listings by how well they fit your business profile.
              </span>
            </span>
          </label>
          <SelectField
            id="type"
            label="Type"
            options={TYPE_OPTIONS}
            value={filters.type}
            onChange={(event) => updateFilters({ type: event.target.value })}
          />
          <SelectField
            id="status"
            label="Status"
            options={STATUS_OPTIONS}
            value={filters.status || 'active'}
            onChange={(event) =>
              updateFilters({ status: event.target.value === 'active' ? '' : event.target.value })
            }
          />
          <SelectField
            id="closingWithinDays"
            label="Closing"
            options={CLOSING_OPTIONS}
            value={filters.closingWithinDays}
            onChange={(event) => updateFilters({ closingWithinDays: event.target.value })}
          />
          <SelectField
            id="agency"
            label="Agency"
            options={agencyOptions}
            value={filters.agency}
            onChange={(event) => updateFilters({ agency: event.target.value })}
          />
          <TextField
            id="naics"
            label="NAICS code"
            inputMode="numeric"
            placeholder="e.g. 541512"
            defaultValue={filters.naics}
            key={`naics-${filters.naics}`}
            onBlur={(event) => {
              const value = event.target.value.trim()
              if (value === filters.naics) return
              if (value && !/^\d{2,6}$/.test(value)) return
              updateFilters({ naics: value })
            }}
            hint="Applies to contracts. Press Tab to apply."
          />
          <TextField
            id="state"
            label="Place of performance (state)"
            placeholder="e.g. VA"
            defaultValue={filters.state}
            key={`state-${filters.state}`}
            onBlur={(event) => {
              const value = event.target.value.trim()
              if (value !== filters.state) updateFilters({ state: value })
            }}
          />
          {hasFilters && (
            <Button variant="ghost" className="w-full" onClick={() => setSearchParams({})}>
              Clear all filters
            </Button>
          )}
        </aside>

        <section aria-live="polite">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-600">
              {data ? (
                <>
                  <span className="font-semibold text-slate-900">
                    {data.total.toLocaleString()}
                  </span>{' '}
                  {data.total === 1 ? 'opportunity' : 'opportunities'}
                </>
              ) : (
                ' '
              )}
            </p>
            <div className="w-48">
              <SelectField
                id="sort"
                label=""
                aria-label="Sort by"
                options={SORT_OPTIONS}
                value={filters.sort}
                onChange={(event) => updateFilters({ sort: event.target.value })}
              />
            </div>
          </div>

          {data && !loading && !error && rankingNote(data, filters.forProfile === 'true') && (
            <p className="mb-4 text-xs text-slate-500">
              {rankingNote(data, filters.forProfile === 'true')}
            </p>
          )}

          {!loading && error && (
            <Alert tone="error">
              {error.message}
              {filters.forProfile === 'true' && error.status === 400 && (
                <>
                  {' '}
                  <Link to="/profile" className="font-semibold underline">
                    Create your business profile
                  </Link>
                </>
              )}
            </Alert>
          )}

          {loading && !data && (
            <div className="flex justify-center py-16">
              <Spinner className="size-6 text-brand-600" />
            </div>
          )}

          {data && !(error && !loading) && (
            <div className={loading ? 'opacity-60 transition-opacity' : undefined}>
              {data.items.length === 0 ? (
                <div className="rounded-lg bg-white p-10 text-center ring-1 ring-slate-200">
                  <p className="font-medium text-slate-900">No opportunities match your search</p>
                  <p className="mt-1 text-sm text-slate-500">
                    Try different keywords or remove some filters.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {data.items.map((opportunity) => (
                    <OpportunityCard key={opportunity.id} opportunity={opportunity} />
                  ))}
                  <Pagination
                    page={data.page}
                    totalPages={data.totalPages}
                    onChange={(page) => {
                      updateFilters({ page: String(page) })
                      window.scrollTo({ top: 0, behavior: 'smooth' })
                    }}
                  />
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </>
  )
}
