import { Link } from 'react-router'
import { cn } from '../../lib/cn.js'

const tileClass =
  'rounded-lg bg-white px-5 py-4 shadow-xs ring-1 ring-slate-200 transition hover:ring-brand-300'

// In-page targets use a plain anchor so the browser scrolls to the section.
function TileLink({ to, children }) {
  return to.startsWith('#') ? (
    <a href={to} className={tileClass}>
      {children}
    </a>
  ) : (
    <Link to={to} className={tileClass}>
      {children}
    </Link>
  )
}

function Tile({ label, value, to, note, warning = false }) {
  return (
    <TileLink to={to}>
      <p className="text-sm text-slate-600">{label}</p>
      <p
        className={cn(
          'mt-1 flex items-center gap-1.5 text-2xl font-semibold',
          warning ? 'text-red-700' : 'text-slate-900',
        )}
      >
        {warning && (
          <svg viewBox="0 0 20 20" fill="currentColor" className="size-5" aria-hidden="true">
            <path
              fillRule="evenodd"
              d="M8.485 2.495c.673-1.167 2.357-1.167 3.03 0l6.28 10.875c.673 1.167-.17 2.625-1.516 2.625H3.72c-1.347 0-2.189-1.458-1.515-2.625L8.485 2.495ZM10 6a.75.75 0 0 1 .75.75v3.5a.75.75 0 0 1-1.5 0v-3.5A.75.75 0 0 1 10 6Zm0 9a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z"
              clipRule="evenodd"
            />
          </svg>
        )}
        {value.toLocaleString()}
      </p>
      {note && <p className="mt-0.5 text-xs text-slate-500">{note}</p>}
    </TileLink>
  )
}

export default function StatTiles({ saved, plans, tasks }) {
  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      <Tile label="Saved opportunities" value={saved.total} to="/saved" />
      <Tile label="Action plans" value={plans.total} to="#plans" />
      <Tile
        label="Pending tasks"
        value={tasks.total}
        to="#tasks"
        note={tasks.total > 0 ? `${tasks.dueThisWeek} due in the next 7 days` : undefined}
      />
      <Tile
        label="Overdue tasks"
        value={tasks.overdue}
        to="#tasks"
        warning={tasks.overdue > 0}
        note={tasks.overdue > 0 ? 'Past their due date' : 'Nothing overdue'}
      />
    </div>
  )
}
