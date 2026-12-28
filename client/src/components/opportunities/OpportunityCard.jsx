import { Link } from 'react-router'
import { cn } from '../../lib/cn.js'
import { formatCurrency, formatDate } from '../../lib/format.js'
import { MatchBadge, MatchReasons } from './MatchBadge.jsx'
import { DeadlineText, StatusBadge, TypeBadge } from './OpportunityBadges.jsx'
import SaveButton from './SaveButton.jsx'

export default function OpportunityCard({ opportunity, onSavedChange, className, children }) {
  const { id, title, agency, office, number, closeDate, postedDate, status, type, snippet } =
    opportunity
  const ceiling = formatCurrency(opportunity.award?.ceiling)
  const { match } = opportunity

  return (
    <article
      className={cn(
        'rounded-lg bg-white p-5 shadow-xs ring-1 ring-slate-200 transition hover:ring-brand-300',
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {match && <MatchBadge level={match.level} />}
          <TypeBadge type={type} />
          <StatusBadge status={status} closeDate={closeDate} />
          {opportunity.setAside && (
            <span className="text-xs text-slate-500">{opportunity.setAside}</span>
          )}
        </div>
        {opportunity.saved !== undefined && (
          <SaveButton
            opportunityId={id}
            saved={opportunity.saved}
            onChange={onSavedChange}
            className="-my-1.5 -mr-1.5"
          />
        )}
      </div>

      <h3 className="mt-3 text-base font-semibold text-slate-900">
        <Link to={`/opportunities/${id}`} className="hover:text-brand-700">
          {title}
        </Link>
      </h3>
      <p className="mt-1 text-sm text-slate-600">
        {[agency, office].filter(Boolean).join(' · ')}
        {number && <span className="text-slate-400"> · {number}</span>}
      </p>

      {snippet && <p className="mt-3 line-clamp-2 text-sm text-slate-600">{snippet}</p>}

      {match && <MatchReasons reasons={match.reasons} limit={3} className="mt-3" />}

      <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm">
        <div className="flex gap-1.5">
          <dt className="text-slate-500">Deadline:</dt>
          <dd>
            {formatDate(closeDate) && (
              <span className="text-slate-900">{formatDate(closeDate)} · </span>
            )}
            <DeadlineText closeDate={closeDate} status={status} />
          </dd>
        </div>
        {postedDate && (
          <div className="flex gap-1.5">
            <dt className="text-slate-500">Posted:</dt>
            <dd className="text-slate-900">{formatDate(postedDate)}</dd>
          </div>
        )}
        {ceiling && (
          <div className="flex gap-1.5">
            <dt className="text-slate-500">Award ceiling:</dt>
            <dd className="text-slate-900">{ceiling}</dd>
          </div>
        )}
        {opportunity.naicsCodes?.length > 0 && (
          <div className="flex gap-1.5">
            <dt className="text-slate-500">NAICS:</dt>
            <dd className="text-slate-900">{opportunity.naicsCodes.join(', ')}</dd>
          </div>
        )}
      </dl>

      {children}
    </article>
  )
}
