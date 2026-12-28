import { Link } from 'react-router'
import { DeadlineText, TypeBadge } from '../opportunities/OpportunityBadges.jsx'
import Card from '../ui/Card.jsx'
import EmptyState from './EmptyState.jsx'
import SectionLink from './SectionLink.jsx'

export default function SavedList({ saved }) {
  return (
    <Card
      title="Saved opportunities"
      description="Your saved listings, nearest deadline first."
      actions={saved.total > 0 && <SectionLink to="/saved">View all ({saved.total})</SectionLink>}
    >
      {saved.items.length ? (
        <ul className="divide-y divide-slate-100">
          {saved.items.map(({ id, opportunity, plan }) => (
            <li
              key={id}
              className="flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0"
            >
              <div className="min-w-0">
                <Link
                  to={`/opportunities/${opportunity.id}`}
                  className="block truncate text-sm font-medium text-slate-900 hover:text-brand-700"
                  title={opportunity.title}
                >
                  {opportunity.title}
                </Link>
                <p className="mt-0.5 text-xs">
                  <DeadlineText closeDate={opportunity.closeDate} status={opportunity.status} />
                  {plan?.total > 0 && (
                    <span className="text-slate-500">
                      {' · '}
                      Plan {plan.completed} of {plan.total} done
                    </span>
                  )}
                </p>
              </div>
              <TypeBadge type={opportunity.type} />
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState>Save listings with the bookmark icon to keep track of them here.</EmptyState>
      )}
    </Card>
  )
}
