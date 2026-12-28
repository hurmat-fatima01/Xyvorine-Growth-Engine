import { adminApi } from '../../api/admin.js'
import AdminView from '../../components/admin/AdminView.jsx'
import DataTable from '../../components/admin/DataTable.jsx'
import { operationLabel } from '../../components/admin/labels.js'
import PeriodSelect from '../../components/admin/PeriodSelect.jsx'
import { usePeriod } from '../../components/admin/usePeriod.js'
import Card from '../../components/ui/Card.jsx'
import { formatDateTime, formatDuration } from '../../lib/format.js'
import { useRequest } from '../../lib/useRequest.js'

function UserCell({ user }) {
  if (!user) return <span className="text-slate-400">—</span>
  return <span title={user.email}>{user.name}</span>
}

const requestColumns = [
  { key: 'at', header: 'Time', render: (row) => formatDateTime(row.at) },
  {
    key: 'route',
    header: 'Request',
    render: (row) => (
      <code className="text-xs">
        {row.status} {row.method} {row.path}
      </code>
    ),
  },
  {
    key: 'message',
    header: 'Message',
    render: (row) => (
      <details className="max-w-md">
        <summary className="cursor-pointer truncate">{row.message ?? row.code}</summary>
        <p className="mt-1 text-xs text-slate-500">
          Request ID <code>{row.requestId}</code>
        </p>
        {row.stack && (
          <pre className="mt-1 max-h-48 overflow-auto rounded bg-slate-50 p-2 text-[11px] leading-4 whitespace-pre-wrap text-slate-600">
            {row.stack}
          </pre>
        )}
      </details>
    ),
  },
  { key: 'user', header: 'User', render: (row) => <UserCell user={row.user} /> },
]

const aiColumns = [
  { key: 'at', header: 'Time', render: (row) => formatDateTime(row.at) },
  { key: 'operation', header: 'Operation', render: (row) => operationLabel(row.operation) },
  {
    key: 'errorCode',
    header: 'Error',
    render: (row) => <code className="text-xs">{row.errorCode ?? 'Unknown'}</code>,
  },
  {
    key: 'durationMs',
    header: 'After',
    align: 'right',
    render: (row) => formatDuration(row.durationMs),
  },
  { key: 'user', header: 'User', render: (row) => <UserCell user={row.user} /> },
]

const syncColumns = [
  { key: 'at', header: 'Time', render: (row) => formatDateTime(row.at) },
  { key: 'label', header: 'Source' },
  {
    key: 'trigger',
    header: 'Trigger',
    render: (row) => (row.trigger === 'manual' ? 'Manual' : 'Scheduled'),
  },
  {
    key: 'error',
    header: 'Error',
    render: (row) => <span className="text-red-700">{row.error ?? 'No message recorded'}</span>,
  },
]

export default function AdminErrorsPage() {
  const [days, setDays] = usePeriod()
  const request = useRequest(() => adminApi.errors(days), days)

  return (
    <div className="space-y-6">
      <PeriodSelect value={days} onChange={setDays} />

      <AdminView request={request}>
        {(data) => (
          <div className="space-y-6">
            <Card
              title="Server errors"
              description="Requests that failed on the server. Kept for 30 days; the latest 100 are shown."
            >
              <DataTable
                columns={requestColumns}
                rows={data.requests}
                empty="No server errors in this period."
              />
            </Card>
            <Card title="Failed AI requests" description="The latest 50 in this period.">
              <DataTable
                columns={aiColumns}
                rows={data.ai}
                empty="No failed AI requests in this period."
              />
            </Card>
            <Card title="Failed syncs">
              <DataTable
                columns={syncColumns}
                rows={data.sync}
                empty="No failed syncs in this period."
              />
            </Card>
          </div>
        )}
      </AdminView>
    </div>
  )
}
