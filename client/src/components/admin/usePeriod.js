import { useSearchParams } from 'react-router'

export const PERIODS = [7, 30, 90]
const DEFAULT_PERIOD = 30

/** The selected period in days, kept in the URL so it survives reloads and links. */
export function usePeriod() {
  const [searchParams, setSearchParams] = useSearchParams()
  const days = Number(searchParams.get('days'))
  const period = PERIODS.includes(days) ? days : DEFAULT_PERIOD

  function setPeriod(next) {
    const params = new URLSearchParams(searchParams)
    if (next === DEFAULT_PERIOD) params.delete('days')
    else params.set('days', String(next))
    setSearchParams(params, { replace: true })
  }

  return [period, setPeriod]
}
