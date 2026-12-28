import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { adminApi } from '../../api/admin.js'
import { useAuth } from '../../auth/useAuth.js'
import AdminView from '../../components/admin/AdminView.jsx'
import DataTable from '../../components/admin/DataTable.jsx'
import Alert from '../../components/ui/Alert.jsx'
import Badge from '../../components/ui/Badge.jsx'
import Button from '../../components/ui/Button.jsx'
import Card from '../../components/ui/Card.jsx'
import Pagination from '../../components/ui/Pagination.jsx'
import { formatCount, formatDate, formatRelative } from '../../lib/format.js'
import { useRequest } from '../../lib/useRequest.js'

const selectClass =
  'rounded-md border-0 py-1.5 pr-8 pl-3 text-sm text-slate-900 ring-1 ring-slate-300 ring-inset focus:ring-2 focus:ring-brand-600'

function UserActions({ user, isSelf, onChange }) {
  const [busy, setBusy] = useState(null)

  if (isSelf) return <span className="text-xs text-slate-500">Your account</span>

  async function apply(action, changes, question) {
    if (!window.confirm(question)) return
    setBusy(action)
    try {
      await onChange(user, changes)
    } finally {
      setBusy(null)
    }
  }

  const isAdmin = user.role === 'admin'
  const disabled = Boolean(user.disabledAt)
  return (
    <div className="flex justify-end gap-2">
      <Button
        variant="secondary"
        className="px-2.5 py-1 text-xs"
        loading={busy === 'role'}
        disabled={Boolean(busy)}
        onClick={() =>
          apply(
            'role',
            { role: isAdmin ? 'user' : 'admin' },
            isAdmin
              ? `Remove admin access from ${user.name}?`
              : `Give ${user.name} admin access? Admins can see every user and change their access.`,
          )
        }
      >
        {isAdmin ? 'Remove admin' : 'Make admin'}
      </Button>
      <Button
        variant="secondary"
        className="px-2.5 py-1 text-xs"
        loading={busy === 'access'}
        disabled={Boolean(busy)}
        onClick={() =>
          apply(
            'access',
            { disabled: !disabled },
            disabled
              ? `Enable ${user.name}'s account? They will be able to sign in again.`
              : `Disable ${user.name}'s account? They will be signed out and unable to sign in.`,
          )
        }
      >
        {disabled ? 'Enable' : 'Disable'}
      </Button>
    </div>
  )
}

export default function AdminUsersPage() {
  const { user: currentUser } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const filters = {
    q: searchParams.get('q') ?? '',
    role: searchParams.get('role') ?? '',
    status: searchParams.get('status') ?? '',
    page: Math.max(1, Number.parseInt(searchParams.get('page'), 10) || 1),
  }
  const key = JSON.stringify(filters)
  const request = useRequest(
    () =>
      adminApi.users({
        q: filters.q || undefined,
        role: filters.role || undefined,
        status: filters.status || undefined,
        page: filters.page,
      }),
    key,
  )
  const [query, setQuery] = useState(filters.q)
  const [updates, setUpdates] = useState({})
  const [actionError, setActionError] = useState(null)

  // Changing a filter returns to the first page.
  function update(changes) {
    const params = new URLSearchParams(searchParams)
    for (const [name, value] of Object.entries({ ...changes, page: changes.page ?? '' })) {
      if (value) params.set(name, String(value))
      else params.delete(name)
    }
    setSearchParams(params)
  }

  async function changeUser(user, changes) {
    setActionError(null)
    try {
      const updated = await adminApi.updateUser(user.id, changes)
      setUpdates((current) => ({
        ...current,
        [user.id]: { role: updated.role, disabledAt: updated.disabledAt ?? null },
      }))
    } catch (error) {
      setActionError(error.message)
    }
  }

  const columns = [
    {
      key: 'name',
      header: 'User',
      render: (user) => (
        <div className="min-w-48">
          <p className="font-medium text-slate-900">{user.name}</p>
          <p className="text-xs text-slate-500">{user.email}</p>
        </div>
      ),
    },
    {
      key: 'businessName',
      header: 'Business',
      render: (user) => user.businessName ?? <span className="text-slate-400">No profile</span>,
    },
    {
      key: 'role',
      header: 'Role',
      render: (user) => (
        <div className="flex flex-wrap gap-1.5">
          {user.role === 'admin' ? <Badge tone="violet">Admin</Badge> : <Badge>User</Badge>}
          {user.disabledAt && <Badge tone="red">Disabled</Badge>}
        </div>
      ),
    },
    { key: 'createdAt', header: 'Joined', render: (user) => formatDate(user.createdAt) },
    {
      key: 'lastLoginAt',
      header: 'Last sign-in',
      render: (user) => formatRelative(user.lastLoginAt) ?? '—',
    },
    {
      key: 'savedCount',
      header: 'Saved',
      align: 'right',
      render: (user) => formatCount(user.savedCount),
    },
    {
      key: 'aiRequests',
      header: 'AI requests (30 days)',
      align: 'right',
      render: (user) => formatCount(user.aiRequests),
    },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      render: (user) => (
        <UserActions user={user} isSelf={user.id === currentUser.id} onChange={changeUser} />
      ),
    },
  ]

  return (
    <div className="space-y-6">
      <form
        className="flex flex-wrap items-center gap-3"
        onSubmit={(event) => {
          event.preventDefault()
          update({ q: query.trim() })
        }}
      >
        <label className="sr-only" htmlFor="user-search">
          Search users
        </label>
        <input
          id="user-search"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search by name or email"
          className="w-64 rounded-md border-0 py-1.5 text-sm text-slate-900 ring-1 ring-slate-300 ring-inset placeholder:text-slate-400 focus:ring-2 focus:ring-brand-600"
        />
        <Button type="submit" variant="secondary">
          Search
        </Button>
        <select
          aria-label="Role"
          value={filters.role}
          onChange={(event) => update({ role: event.target.value })}
          className={selectClass}
        >
          <option value="">All roles</option>
          <option value="admin">Admins</option>
          <option value="user">Users</option>
        </select>
        <select
          aria-label="Status"
          value={filters.status}
          onChange={(event) => update({ status: event.target.value })}
          className={selectClass}
        >
          <option value="">Any status</option>
          <option value="active">Active</option>
          <option value="disabled">Disabled</option>
        </select>
      </form>

      {actionError && <Alert tone="error">{actionError}</Alert>}

      <AdminView request={request}>
        {(data) => (
          <Card
            title={`${formatCount(data.total)} ${data.total === 1 ? 'user' : 'users'}`}
            description="Newest first. Admins cannot change their own role or access."
          >
            <DataTable
              columns={columns}
              rows={data.items.map((user) => ({ ...user, ...updates[user.id] }))}
              empty="No users match these filters."
            />
            <div className="mt-4">
              <Pagination
                page={data.page}
                totalPages={data.totalPages}
                onChange={(page) => update({ page: page > 1 ? page : '' })}
              />
            </div>
          </Card>
        )}
      </AdminView>
    </div>
  )
}
