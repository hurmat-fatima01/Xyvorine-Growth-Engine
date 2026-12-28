import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { opportunitiesApi } from '../api/opportunities.js'
import { profileApi } from '../api/profile.js'
import { useAuth } from '../auth/useAuth.js'
import PageHeader from '../components/PageHeader.jsx'
import Alert from '../components/ui/Alert.jsx'
import Card from '../components/ui/Card.jsx'
import Spinner from '../components/ui/Spinner.jsx'
import { formatRelative } from '../lib/format.js'
import { BUSINESS_SIZES } from '../lib/validation.js'

function Detail({ label, children }) {
  return (
    <div>
      <dt className="text-xs font-medium tracking-wide text-slate-500 uppercase">{label}</dt>
      <dd className="mt-1 text-sm text-slate-900">{children || '—'}</dd>
    </div>
  )
}

function ProfileSummary({ profile }) {
  const location = [profile.location?.city, profile.location?.state].filter(Boolean).join(', ')

  return (
    <Card
      title={profile.businessName}
      description={profile.industry}
      actions={
        <Link to="/profile" className="text-sm font-semibold text-brand-600 hover:text-brand-700">
          Edit
        </Link>
      }
    >
      <dl className="grid gap-5 sm:grid-cols-3">
        <Detail label="Location">{location}</Detail>
        <Detail label="Size">
          {BUSINESS_SIZES.find((option) => option.value === profile.size && option.value)?.label}
        </Detail>
        <Detail label="NAICS codes">{profile.naicsCodes.join(', ')}</Detail>
        <Detail label="Certifications">{profile.certifications.join(', ')}</Detail>
        <Detail label="Products and services">{profile.productsAndServices.join(', ')}</Detail>
        <Detail label="Areas of interest">{profile.areasOfInterest.join(', ')}</Detail>
      </dl>
    </Card>
  )
}

export default function DashboardPage() {
  const { user } = useAuth()
  const [state, setState] = useState({ status: 'loading', profile: null, error: null })

  useEffect(() => {
    let active = true
    profileApi
      .get()
      .then((profile) => active && setState({ status: 'ready', profile, error: null }))
      .catch((error) => active && setState({ status: 'error', profile: null, error }))
    return () => {
      active = false
    }
  }, [])

  return (
    <>
      <PageHeader title={`Welcome, ${user.name.split(' ')[0]}`} />

      {state.status === 'loading' && (
        <div className="flex justify-center py-16">
          <Spinner className="size-6 text-brand-600" />
        </div>
      )}

      {state.status === 'error' && <Alert tone="error">{state.error.message}</Alert>}

      {state.status === 'ready' &&
        (state.profile ? (
          <ProfileSummary profile={state.profile} />
        ) : (
          <Card title="Complete your business profile">
            <p className="text-sm text-slate-600">
              Opportunity recommendations are based on your business profile. Add your industry,
              services and certifications to get started.
            </p>
            <Link
              to="/profile"
              className="mt-4 inline-flex rounded-md bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
            >
              Create business profile
            </Link>
          </Card>
        ))}

      <RecentSearches />
    </>
  )
}

function searchLink(search) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(search.filters ?? {})) {
    if (value === undefined || value === null || value === false || value === '') continue
    if (key === 'status' && value === 'active') continue
    params.set(key, String(value))
  }
  if (search.query) params.set('q', search.query)
  return `/opportunities?${params}`
}

function RecentSearches() {
  const [searches, setSearches] = useState(null)

  useEffect(() => {
    let active = true
    opportunitiesApi
      .recentSearches()
      .then((items) => active && setSearches(items))
      .catch(() => active && setSearches([]))
    return () => {
      active = false
    }
  }, [])

  return (
    <Card
      title="Recent searches"
      className="mt-6"
      actions={
        <Link
          to="/opportunities"
          className="text-sm font-semibold text-brand-600 hover:text-brand-700"
        >
          Browse opportunities
        </Link>
      }
    >
      {searches === null ? (
        <Spinner className="size-5 text-brand-600" />
      ) : searches.length === 0 ? (
        <p className="text-sm text-slate-500">Your searches will appear here.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {searches.map((search) => (
            <li key={search.id} className="flex items-center justify-between gap-4 py-2.5">
              <Link
                to={searchLink(search)}
                className="truncate text-sm font-medium text-slate-900 hover:text-brand-700"
              >
                {search.query || 'Matched to my business profile'}
              </Link>
              <span className="shrink-0 text-xs text-slate-500">
                {search.resultCount?.toLocaleString()} results · {formatRelative(search.createdAt)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
