import { useEffect, useEffectEvent, useState } from 'react'

/**
 * Loads data for a key and reloads when the key changes. Previous data stays available while a
 * reload is in flight, so views can keep their layout instead of flashing a spinner.
 */
export function useRequest(request, key) {
  const [version, setVersion] = useState(0)
  const token = `${key}#${version}`
  const [state, setState] = useState({ token: null, data: null, error: null })
  const run = useEffectEvent(() => request())

  useEffect(() => {
    let active = true
    run()
      .then((data) => active && setState({ token, data, error: null }))
      .catch((error) => active && setState((current) => ({ token, data: current.data, error })))
    return () => {
      active = false
    }
  }, [token])

  return {
    data: state.data,
    error: state.error,
    loading: state.token !== token,
    reload: () => setVersion((current) => current + 1),
  }
}
