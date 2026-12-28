import { Navigate, Outlet, useLocation } from 'react-router'
import Spinner from '../components/ui/Spinner.jsx'
import { useAuth } from './useAuth.js'

function FullPageSpinner() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center">
      <Spinner className="size-6 text-brand-600" />
    </div>
  )
}

export function RequireAuth() {
  const { user, status } = useAuth()
  const location = useLocation()

  if (status === 'loading') return <FullPageSpinner />
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />
  return <Outlet />
}

export function RequireAdmin() {
  const { user } = useAuth()
  if (user?.role !== 'admin') return <Navigate to="/dashboard" replace />
  return <Outlet />
}

export function GuestOnly() {
  const { user, status } = useAuth()

  if (status === 'loading') return <FullPageSpinner />
  if (user) return <Navigate to="/dashboard" replace />
  return <Outlet />
}
