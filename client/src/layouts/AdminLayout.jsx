import { NavLink, Outlet } from 'react-router'
import PageHeader from '../components/PageHeader.jsx'
import { cn } from '../lib/cn.js'

const tabs = [
  { to: '/admin', label: 'Overview', end: true },
  { to: '/admin/users', label: 'Users' },
  { to: '/admin/ai-usage', label: 'AI usage' },
  { to: '/admin/data', label: 'Data and sync' },
  { to: '/admin/errors', label: 'Errors' },
]

export default function AdminLayout() {
  return (
    <>
      <PageHeader
        title="Administration"
        description="Users, platform activity, AI usage and data health."
      />
      <nav className="-mt-4 mb-8 flex gap-1 overflow-x-auto border-b border-slate-200">
        {tabs.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            end={tab.end}
            className={({ isActive }) =>
              cn(
                '-mb-px border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap',
                isActive
                  ? 'border-brand-600 text-brand-700'
                  : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900',
              )
            }
          >
            {tab.label}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </>
  )
}
