import { cn } from '../../lib/cn.js'

export default function ProgressMeter({ value, max, label = 'Tasks completed', className }) {
  const percent = max ? Math.min(100, (value / max) * 100) : 0
  return (
    <div className={cn('flex items-center gap-3', className)}>
      <div
        className="h-1.5 flex-1 overflow-hidden rounded-full bg-emerald-100"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={value}
      >
        <div
          className="h-full rounded-full bg-emerald-600 transition-all"
          style={{ width: `${percent}%` }}
        />
      </div>
      <span className="shrink-0 text-xs text-slate-600">
        {value} of {max} done
      </span>
    </div>
  )
}
