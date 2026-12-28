import { Link } from 'react-router'
import { formatRelative } from '../../lib/format.js'
import Card from '../ui/Card.jsx'
import EmptyState from './EmptyState.jsx'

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

export default function RecentSearches({ searches }) {
  return (
    <Card title="Recent searches">
      {searches.length ? (
        <ul className="divide-y divide-slate-100">
          {searches.map((search) => (
            <li key={search.id} className="py-2.5 first:pt-0 last:pb-0">
              <Link
                to={searchLink(search)}
                className="block truncate text-sm font-medium text-slate-900 hover:text-brand-700"
              >
                {search.query || 'Matched to my business profile'}
              </Link>
              <span className="text-xs text-slate-500">
                {search.resultCount?.toLocaleString()} results · {formatRelative(search.createdAt)}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState>Your searches will appear here.</EmptyState>
      )}
    </Card>
  )
}
