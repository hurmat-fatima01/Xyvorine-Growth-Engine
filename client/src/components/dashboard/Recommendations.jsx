import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { dashboardApi } from '../../api/dashboard.js'
import { MatchBadge, MatchReasons } from '../opportunities/MatchBadge.jsx'
import { DeadlineText, TypeBadge } from '../opportunities/OpportunityBadges.jsx'
import SaveButton from '../opportunities/SaveButton.jsx'
import Button from '../ui/Button.jsx'
import Card from '../ui/Card.jsx'
import Spinner from '../ui/Spinner.jsx'
import EmptyState from './EmptyState.jsx'
import SectionLink from './SectionLink.jsx'

function Recommendation({ item }) {
  return (
    <li className="py-4 first:pt-0 last:pb-0">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {item.match?.level && <MatchBadge level={item.match.level} />}
          <TypeBadge type={item.type} />
        </div>
        <SaveButton opportunityId={item.id} saved={item.saved} className="-my-1.5 -mr-1.5" />
      </div>
      <Link
        to={`/opportunities/${item.id}`}
        className="mt-2 block text-sm font-semibold text-slate-900 hover:text-brand-700"
      >
        {item.title}
      </Link>
      <p className="mt-0.5 text-sm text-slate-600">
        {item.agency && <>{item.agency} · </>}
        <DeadlineText closeDate={item.closeDate} status={item.status} />
      </p>
      <MatchReasons reasons={item.match?.reasons} limit={2} className="mt-2" />
    </li>
  )
}

export default function Recommendations() {
  const [state, setState] = useState({ status: 'loading', data: null, error: null })

  const load = useCallback(() => {
    let active = true
    dashboardApi
      .recommendations()
      .then((data) => active && setState({ status: 'ready', data, error: null }))
      .catch((error) => active && setState({ status: 'error', data: null, error }))
    return () => {
      active = false
    }
  }, [])

  useEffect(() => load(), [load])

  function retry() {
    setState({ status: 'loading', data: null, error: null })
    load()
  }

  return (
    <Card
      title="Recommended for you"
      description="Open listings that match your business profile most closely."
      actions={<SectionLink to="/opportunities?forProfile=true">See all matches</SectionLink>}
    >
      {state.status === 'loading' && (
        <div className="flex items-center gap-3 py-4 text-sm text-slate-500">
          <Spinner className="size-5 text-brand-600" />
          Ranking open listings against your profile…
        </div>
      )}

      {state.status === 'error' && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-red-700">{state.error.message}</p>
          <Button variant="secondary" onClick={retry}>
            Try again
          </Button>
        </div>
      )}

      {state.status === 'ready' &&
        (state.data.items.length ? (
          <>
            <ul className="divide-y divide-slate-100">
              {state.data.items.map((item) => (
                <Recommendation key={item.id} item={item} />
              ))}
            </ul>
            <p className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500">
              Match levels are guidance based on your profile, not an eligibility decision. The
              issuing agency decides who can apply.
            </p>
          </>
        ) : (
          <EmptyState>
            No open listings match your profile closely right now. Adding more services,
            capabilities or NAICS codes to your profile can widen the search.
          </EmptyState>
        ))}
    </Card>
  )
}
