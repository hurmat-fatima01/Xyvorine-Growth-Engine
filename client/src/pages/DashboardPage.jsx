import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { dashboardApi } from '../api/dashboard.js'
import { useAuth } from '../auth/useAuth.js'
import PageHeader from '../components/PageHeader.jsx'
import PendingTasks from '../components/dashboard/PendingTasks.jsx'
import PlanList from '../components/dashboard/PlanList.jsx'
import ProfileSummary from '../components/dashboard/ProfileSummary.jsx'
import RecentAnalyses from '../components/dashboard/RecentAnalyses.jsx'
import RecentSearches from '../components/dashboard/RecentSearches.jsx'
import Recommendations from '../components/dashboard/Recommendations.jsx'
import SavedList from '../components/dashboard/SavedList.jsx'
import StatTiles from '../components/dashboard/StatTiles.jsx'
import Alert from '../components/ui/Alert.jsx'
import Card from '../components/ui/Card.jsx'
import Spinner from '../components/ui/Spinner.jsx'

function ProfilePrompt() {
  return (
    <Card title="Complete your business profile">
      <p className="text-sm text-slate-600">
        Recommendations and fit checks are based on your business profile. Add your industry,
        services and certifications to get started.
      </p>
      <Link
        to="/profile"
        className="mt-4 inline-flex rounded-md bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
      >
        Create business profile
      </Link>
    </Card>
  )
}

export default function DashboardPage() {
  const { user } = useAuth()
  const [state, setState] = useState({ status: 'loading', data: null, error: null })

  const load = useCallback(() => {
    let active = true
    dashboardApi
      .get()
      .then((data) => active && setState({ status: 'ready', data, error: null }))
      .catch(
        (error) =>
          // A failed background refresh keeps the figures already on screen.
          active &&
          setState((current) => (current.data ? current : { ...current, status: 'error', error })),
      )
    return () => {
      active = false
    }
  }, [])

  useEffect(() => load(), [load])

  const { data } = state

  return (
    <>
      <PageHeader
        title={`Welcome, ${user.name.split(' ')[0]}`}
        description="Your opportunities, plans and tasks at a glance."
      />

      {state.status === 'loading' && (
        <div className="flex justify-center py-16">
          <Spinner className="size-6 text-brand-600" />
        </div>
      )}

      {state.status === 'error' && <Alert tone="error">{state.error.message}</Alert>}

      {data && (
        <div className="space-y-6">
          {!data.profile && <ProfilePrompt />}
          <StatTiles saved={data.saved} plans={data.plans} tasks={data.tasks} />

          <div className="grid items-start gap-6 lg:grid-cols-3">
            <div className="space-y-6 lg:col-span-2">
              {data.profile && <Recommendations />}
              <SavedList saved={data.saved} />
              <PlanList plans={data.plans} />
            </div>
            <div className="space-y-6">
              <PendingTasks tasks={data.tasks} onChanged={load} />
              <RecentAnalyses items={data.recentAnalyses} />
              {data.profile && <ProfileSummary profile={data.profile} />}
              <RecentSearches searches={data.recentSearches} />
            </div>
          </div>
        </div>
      )}
    </>
  )
}
