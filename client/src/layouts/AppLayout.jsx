import { useState } from 'react'
import { Link, NavLink, Outlet, useNavigate, useNavigation } from 'react-router'
import { useAuth } from '../auth/useAuth.js'
import { cn } from '../lib/cn.js'

const navigation = [
  { to: '/dashboard', label: 'Dashboard' },
  { to: '/opportunities', label: 'Opportunities' },
  { to: '/saved', label: 'Saved' },
  { to: '/profile', label: 'Business profile' },
  { to: '/account', label: 'Account' },
]

const adminNavigation = { to: '/admin', label: 'Admin' }

function navClass({ isActive }) {
  return cn(
    'rounded-md px-3 py-2 text-sm font-medium',
    isActive
      ? 'bg-brand-50 text-brand-700'
      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
  )
}

export default function AppLayout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const { state: navigationState } = useNavigation()
  const [menuOpen, setMenuOpen] = useState(false)
  const links = user.role === 'admin' ? [...navigation, adminNavigation] : navigation

  async function handleLogout() {
    await logout()
    navigate('/login', { replace: true })
  }

  return (
    <div className="flex min-h-screen flex-col">
      {navigationState === 'loading' && (
        <div
          role="progressbar"
          aria-label="Loading page"
          className="fixed inset-x-0 top-0 z-50 h-0.5 animate-pulse bg-brand-600"
        />
      )}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-6 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-8">
            <Link to="/dashboard" className="text-lg font-semibold tracking-tight text-slate-900">
              Xyvorine <span className="text-brand-600">Growth Engine</span>
            </Link>
            <nav className="hidden items-center gap-1 md:flex">
              {links.map((item) => (
                <NavLink key={item.to} to={item.to} className={navClass}>
                  {item.label}
                </NavLink>
              ))}
            </nav>
          </div>

          <div className="hidden items-center gap-4 md:flex">
            <span className="text-sm text-slate-600">{user.email}</span>
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-md px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            >
              Sign out
            </button>
          </div>

          <button
            type="button"
            className="rounded-md p-2 text-slate-600 hover:bg-slate-100 md:hidden"
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
            onClick={() => setMenuOpen((open) => !open)}
          >
            <span className="sr-only">Toggle menu</span>
            <svg
              className="size-6"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
            >
              <path
                strokeLinecap="round"
                d={menuOpen ? 'M6 6l12 12M18 6L6 18' : 'M4 7h16M4 12h16M4 17h16'}
              />
            </svg>
          </button>
        </div>

        {menuOpen && (
          <nav id="mobile-menu" className="space-y-1 border-t border-slate-200 px-4 py-3 md:hidden">
            {links.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={(state) => cn(navClass(state), 'block')}
                onClick={() => setMenuOpen(false)}
              >
                {item.label}
              </NavLink>
            ))}
            <button
              type="button"
              onClick={handleLogout}
              className="block w-full rounded-md px-3 py-2 text-left text-sm font-medium text-slate-600 hover:bg-slate-100"
            >
              Sign out
            </button>
          </nav>
        )}
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6 lg:px-8">
        <Outlet />
      </main>
    </div>
  )
}
