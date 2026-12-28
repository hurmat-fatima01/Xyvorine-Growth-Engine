import { useState } from 'react'
import { savedApi } from '../../api/saved.js'
import { cn } from '../../lib/cn.js'

function BookmarkIcon({ filled }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.5"
      className="size-5"
      aria-hidden="true"
    >
      <path
        strokeLinejoin="round"
        d="M6.75 3.75h10.5a.75.75 0 0 1 .75.75v15.69a.375.375 0 0 1-.6.3L12 16.5l-5.4 3.99a.375.375 0 0 1-.6-.3V4.5a.75.75 0 0 1 .75-.75Z"
      />
    </svg>
  )
}

/** Bookmark toggle. Updates immediately and rolls back if the request fails. */
export default function SaveButton({
  opportunityId,
  saved,
  onChange,
  showLabel = false,
  className,
}) {
  const [current, setCurrent] = useState(Boolean(saved))
  const [previous, setPrevious] = useState(saved)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  if (saved !== previous) {
    setPrevious(saved)
    setCurrent(Boolean(saved))
  }

  async function toggle() {
    const next = !current
    setCurrent(next)
    setBusy(true)
    setError(null)
    try {
      if (next) await savedApi.save(opportunityId)
      else await savedApi.remove(opportunityId)
      onChange?.(next)
    } catch {
      setCurrent(!next)
      setError(next ? 'Could not save' : 'Could not remove')
    } finally {
      setBusy(false)
    }
  }

  const action = current ? 'Remove from saved' : 'Save opportunity'
  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      {error && (
        <span role="alert" className="text-xs text-red-700">
          {error}
        </span>
      )}
      <button
        type="button"
        onClick={toggle}
        disabled={busy}
        aria-pressed={current}
        aria-label={showLabel ? undefined : action}
        title={action}
        className={cn(
          'inline-flex items-center gap-1.5 rounded-md text-sm font-medium transition-colors disabled:cursor-wait',
          showLabel ? 'px-3 py-1.5 ring-1 ring-inset' : 'p-1.5',
          showLabel &&
            (current
              ? 'bg-brand-50 text-brand-700 ring-brand-200 hover:bg-brand-100'
              : 'bg-white text-slate-700 ring-slate-300 hover:bg-slate-50'),
          !showLabel &&
            (current
              ? 'text-brand-600 hover:bg-brand-50'
              : 'text-slate-400 hover:bg-slate-100 hover:text-slate-600'),
        )}
      >
        <BookmarkIcon filled={current} />
        {showLabel && (current ? 'Saved' : 'Save')}
      </button>
    </span>
  )
}
