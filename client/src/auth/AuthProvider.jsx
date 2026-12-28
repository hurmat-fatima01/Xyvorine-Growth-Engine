import { useCallback, useEffect, useMemo, useState } from 'react'
import { authApi } from '../api/auth.js'
import { AuthContext } from './auth-context.js'

export default function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [status, setStatus] = useState('loading')

  useEffect(() => {
    let active = true
    authApi
      .me()
      .then((current) => active && setUser(current))
      .catch(() => active && setUser(null))
      .finally(() => active && setStatus('ready'))
    return () => {
      active = false
    }
  }, [])

  const login = useCallback(async (credentials) => {
    const current = await authApi.login(credentials)
    setUser(current)
    return current
  }, [])

  const register = useCallback(async (details) => {
    const current = await authApi.register(details)
    setUser(current)
    return current
  }, [])

  const logout = useCallback(async () => {
    try {
      await authApi.logout()
    } finally {
      setUser(null)
    }
  }, [])

  const value = useMemo(
    () => ({ user, status, login, register, logout, setUser }),
    [user, status, login, register, logout],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
