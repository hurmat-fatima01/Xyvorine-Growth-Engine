import { Link } from 'react-router'
import { formatRelative } from '../../lib/format.js'
import { MatchBadge } from '../opportunities/MatchBadge.jsx'
import Card from '../ui/Card.jsx'
import EmptyState from './EmptyState.jsx'

const WORK = {
  analysis: { section: 'analysis', label: () => 'Analysis' },
  fit: { section: 'fit', label: () => 'Fit check' },
  plan: { section: 'plan', label: () => 'Action plan' },
  assistant: {
    section: 'assistant',
    label: (work) => `${work.questions} ${work.questions === 1 ? 'question' : 'questions'} asked`,
  },
}

export default function RecentAnalyses({ items }) {
  return (
    <Card title="Recent AI analyses" description="Listings you have analyzed or asked about.">
      {items.length ? (
        <ul className="divide-y divide-slate-100">
          {items.map(({ opportunity, lastActivityAt, work }) => (
            <li key={opportunity.id} className="py-3 first:pt-0 last:pb-0">
              <div className="flex items-baseline justify-between gap-3">
                <Link
                  to={`/opportunities/${opportunity.id}`}
                  className="truncate text-sm font-medium text-slate-900 hover:text-brand-700"
                  title={opportunity.title}
                >
                  {opportunity.title}
                </Link>
                <span className="shrink-0 text-xs text-slate-500">
                  {formatRelative(lastActivityAt)}
                </span>
              </div>
              <ul className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
                {work.map((entry) => {
                  const kind = WORK[entry.kind]
                  if (!kind) return null
                  return (
                    <li key={entry.kind} className="flex items-center gap-1.5">
                      <Link
                        to={`/opportunities/${opportunity.id}#${kind.section}`}
                        className="font-medium text-brand-600 hover:text-brand-700"
                      >
                        {kind.label(entry)}
                      </Link>
                      {entry.kind === 'fit' && <MatchBadge level={entry.level} />}
                      {entry.stale && <span className="text-amber-800">out of date</span>}
                    </li>
                  )
                })}
              </ul>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState>
          Analyses, fit checks and questions you ask about a listing will appear here.
        </EmptyState>
      )}
    </Card>
  )
}
