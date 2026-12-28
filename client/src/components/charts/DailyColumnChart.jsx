import { useEffect, useRef, useState } from 'react'
import { cn } from '../../lib/cn.js'
import { formatCount, formatDay } from '../../lib/format.js'

const HEIGHT = 200
const MARGIN = { top: 8, right: 8, bottom: 24, left: 44 }
const MAX_BAR = 24
const GAP = 2
const RADIUS = 4

/** Rounds the axis up to a clean value with four even steps. */
function niceScale(max) {
  if (max <= 0) return { top: 4, ticks: [0, 1, 2, 3, 4] }
  const rough = max / 4
  const magnitude = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= rough)
  const clean = Math.max(1, step)
  return { top: clean * 4, ticks: [0, 1, 2, 3, 4].map((i) => i * clean) }
}

// Square at the baseline, rounded at the data end.
function columnPath(x, y, width, height) {
  const r = Math.min(RADIUS, width / 2, height)
  const bottom = y + height
  return [
    `M${x},${bottom}`,
    `V${y + r}`,
    `Q${x},${y} ${x + r},${y}`,
    `H${x + width - r}`,
    `Q${x + width},${y} ${x + width},${y + r}`,
    `V${bottom}`,
    'Z',
  ].join(' ')
}

function useWidth() {
  const ref = useRef(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const element = ref.current
    if (!element) return undefined
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return [ref, width]
}

/**
 * One series of daily values as columns. Hover or focus shows a day's figures; the same figures
 * are available as a table below the chart.
 */
export default function DailyColumnChart({ data, valueLabel, details, className }) {
  const [ref, width] = useWidth()
  const [active, setActive] = useState(null)

  const plotWidth = Math.max(0, width - MARGIN.left - MARGIN.right)
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom
  const { top, ticks } = niceScale(Math.max(0, ...data.map((row) => row.value)))
  const band = data.length ? plotWidth / data.length : 0
  const barWidth = Math.max(1, Math.min(MAX_BAR, band - GAP))
  const y = (value) => MARGIN.top + plotHeight - (value / top) * plotHeight
  const labelEvery = Math.max(1, Math.ceil(data.length / 6))

  function handleKeyDown(event) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    const step = event.key === 'ArrowLeft' ? -1 : 1
    setActive((current) => {
      const start = current ?? (step > 0 ? -1 : data.length)
      return Math.min(data.length - 1, Math.max(0, start + step))
    })
  }

  const activeRow = active === null ? null : data[active]
  const tooltipLeft = activeRow
    ? Math.min(Math.max(MARGIN.left + band * (active + 0.5), 80), width - 80)
    : 0

  return (
    <div className={className}>
      <div
        ref={ref}
        className="relative outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
        tabIndex={0}
        role="group"
        aria-label={`${valueLabel} per day. Use the arrow keys to read each day.`}
        onKeyDown={handleKeyDown}
        onBlur={() => setActive(null)}
        onPointerLeave={() => setActive(null)}
      >
        {width > 0 && (
          <svg width={width} height={HEIGHT} aria-hidden="true">
            {ticks.map((tick) => (
              <g key={tick}>
                <line
                  x1={MARGIN.left}
                  x2={width - MARGIN.right}
                  y1={y(tick)}
                  y2={y(tick)}
                  className="stroke-slate-200"
                  strokeWidth="1"
                />
                <text
                  x={MARGIN.left - 8}
                  y={y(tick)}
                  textAnchor="end"
                  dominantBaseline="middle"
                  className="fill-slate-500 text-[11px]"
                >
                  {formatCount(tick)}
                </text>
              </g>
            ))}

            {data.map((row, i) => {
              const x = MARGIN.left + band * i + (band - barWidth) / 2
              const height = (row.value / top) * plotHeight
              return (
                <g key={row.day}>
                  {height > 0 && (
                    <path
                      d={columnPath(x, y(row.value), barWidth, height)}
                      className={i === active ? 'fill-brand-400' : 'fill-brand-600'}
                    />
                  )}
                  <rect
                    x={MARGIN.left + band * i}
                    y={MARGIN.top}
                    width={band}
                    height={plotHeight}
                    fill="transparent"
                    onPointerEnter={() => setActive(i)}
                  />
                  {(i % labelEvery === 0 || i === data.length - 1) &&
                    (i === data.length - 1 || data.length - 1 - i >= labelEvery / 2) && (
                      <text
                        x={MARGIN.left + band * (i + 0.5)}
                        y={HEIGHT - 6}
                        textAnchor="middle"
                        className="fill-slate-500 text-[11px]"
                      >
                        {formatDay(row.day)}
                      </text>
                    )}
                </g>
              )
            })}
          </svg>
        )}

        <div
          aria-live="polite"
          className={cn(
            'pointer-events-none absolute top-0 -translate-x-1/2 rounded-md bg-white px-3 py-2 text-xs shadow-lg ring-1 ring-slate-200',
            !activeRow && 'sr-only',
          )}
          style={activeRow ? { left: tooltipLeft } : undefined}
        >
          {activeRow && (
            <>
              <p className="text-sm font-semibold text-slate-900">
                {activeRow.value.toLocaleString('en-US')}{' '}
                <span className="font-normal text-slate-600">{valueLabel.toLowerCase()}</span>
              </p>
              <p className="text-slate-500">{formatDay(activeRow.day)}</p>
              {details?.(activeRow).map((item) => (
                <p key={item.label} className="mt-0.5 text-slate-600">
                  <span className="font-medium text-slate-900">
                    {item.value.toLocaleString('en-US')}
                  </span>{' '}
                  {item.label}
                </p>
              ))}
            </>
          )}
        </div>
      </div>

      <details className="mt-2 text-sm">
        <summary className="cursor-pointer text-xs font-medium text-slate-500 select-none hover:text-slate-700">
          Show as table
        </summary>
        <div className="mt-2 max-h-64 overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-slate-500">
              <tr>
                <th className="py-1 font-medium">Day</th>
                <th className="py-1 text-right font-medium">{valueLabel}</th>
                {details?.(data[0] ?? {}).map((item) => (
                  <th key={item.label} className="py-1 text-right font-medium capitalize">
                    {item.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700 tabular-nums">
              {data.map((row) => (
                <tr key={row.day}>
                  <td className="py-1">{formatDay(row.day)}</td>
                  <td className="py-1 text-right">{row.value.toLocaleString('en-US')}</td>
                  {details?.(row).map((item) => (
                    <td key={item.label} className="py-1 text-right">
                      {item.value.toLocaleString('en-US')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  )
}
