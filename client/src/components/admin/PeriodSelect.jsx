import { cn } from '../../lib/cn.js'
import { PERIODS } from './usePeriod.js'

export default function PeriodSelect({ value, onChange }) {
  return (
    <div className="inline-flex rounded-md shadow-xs" role="group" aria-label="Period">
      {PERIODS.map((days, index) => (
        <button
          key={days}
          type="button"
          aria-pressed={value === days}
          onClick={() => onChange(days)}
          className={cn(
            'px-3 py-1.5 text-sm font-medium ring-1 ring-slate-300 ring-inset focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-brand-600',
            index === 0 && 'rounded-l-md',
            index === PERIODS.length - 1 && 'rounded-r-md',
            index > 0 && '-ml-px',
            value === days
              ? 'bg-brand-50 text-brand-700'
              : 'bg-white text-slate-700 hover:bg-slate-50',
          )}
        >
          Last {days} days
        </button>
      ))}
    </div>
  )
}
