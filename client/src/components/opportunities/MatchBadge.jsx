import { cn } from '../../lib/cn.js'
import Badge from '../ui/Badge.jsx'

const LEVELS = {
  strong: { tone: 'green', label: 'Strong match' },
  possible: { tone: 'brand', label: 'Possible match' },
  weak: { tone: 'neutral', label: 'Weak match' },
}

const REASON_STYLES = {
  positive: { icon: '+', className: 'bg-emerald-100 text-emerald-700' },
  negative: { icon: '−', className: 'bg-red-100 text-red-700' },
  caution: { icon: '!', className: 'bg-amber-100 text-amber-800' },
}

export function MatchBadge({ level, className }) {
  const config = LEVELS[level]
  if (!config) return null
  return (
    <Badge tone={config.tone} className={className}>
      {config.label}
    </Badge>
  )
}

export function MatchReasons({ reasons, limit, className }) {
  if (!reasons?.length) return null
  const shown = limit ? reasons.slice(0, limit) : reasons
  return (
    <ul className={cn('space-y-1 text-sm', className)}>
      {shown.map((reason) => {
        const style = REASON_STYLES[reason.tone] ?? REASON_STYLES.caution
        return (
          <li key={reason.text} className="flex items-start gap-2 text-slate-700">
            <span
              aria-hidden="true"
              className={cn(
                'mt-0.5 inline-flex size-4 shrink-0 items-center justify-center rounded-full text-[11px] leading-none font-bold',
                style.className,
              )}
            >
              {style.icon}
            </span>
            {reason.text}
          </li>
        )
      })}
    </ul>
  )
}
