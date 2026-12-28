import { Link } from 'react-router'
import { cn } from '../../lib/cn.js'
import { formatCount } from '../../lib/format.js'

const tileClass = 'block rounded-lg bg-white px-5 py-4 shadow-xs ring-1 ring-slate-200'

function WarningIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" className="size-5" aria-hidden="true">
      <path
        fillRule="evenodd"
        d="M8.485 2.495c.673-1.167 2.357-1.167 3.03 0l6.28 10.875c.673 1.167-.17 2.625-1.516 2.625H3.72c-1.347 0-2.189-1.458-1.515-2.625L8.485 2.495ZM10 6a.75.75 0 0 1 .75.75v3.5a.75.75 0 0 1-1.5 0v-3.5A.75.75 0 0 1 10 6Zm0 9a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z"
        clipRule="evenodd"
      />
    </svg>
  )
}

/**
 * A labelled figure. `to` makes it a link: in-page targets ("#tasks") use a plain anchor so the
 * browser scrolls to the section.
 */
export default function StatTile({ label, value, note, warning = false, to }) {
  const body = (
    <>
      <p className="text-sm text-slate-600">{label}</p>
      <p
        className={cn(
          'mt-1 flex items-center gap-1.5 text-2xl font-semibold',
          warning ? 'text-red-700' : 'text-slate-900',
        )}
      >
        {warning && <WarningIcon />}
        {typeof value === 'number' ? formatCount(value) : value}
      </p>
      {note && <p className="mt-0.5 text-xs text-slate-500">{note}</p>}
    </>
  )

  if (!to) return <div className={tileClass}>{body}</div>
  const linkClass = cn(tileClass, 'transition hover:ring-brand-300')
  return to.startsWith('#') ? (
    <a href={to} className={linkClass}>
      {body}
    </a>
  ) : (
    <Link to={to} className={linkClass}>
      {body}
    </Link>
  )
}
