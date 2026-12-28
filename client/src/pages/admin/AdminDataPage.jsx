import { useState } from 'react'
import { adminApi } from '../../api/admin.js'
import AdminView from '../../components/admin/AdminView.jsx'
import DataTable from '../../components/admin/DataTable.jsx'
import { SOURCE_LABELS } from '../../components/admin/labels.js'
import Alert from '../../components/ui/Alert.jsx'
import Badge from '../../components/ui/Badge.jsx'
import Button from '../../components/ui/Button.jsx'
import Card from '../../components/ui/Card.jsx'
import StatTile from '../../components/ui/StatTile.jsx'
import { formatCount, formatDateTime, formatDuration, formatRelative } from '../../lib/format.js'
import { useRequest } from '../../lib/useRequest.js'

const TYPE_LABELS = { contract: 'Contracts (SAM.gov)', grant: 'Grants (Grants.gov)' }
const STATUS_TONES = { succeeded: 'green', failed: 'red', running: 'brand', skipped: 'neutral' }

function Meter({ value, max, label }) {
  const percent = max ? Math.min(100, (value / max) * 100) : 0
  const tone = percent >= 90 ? 'bg-red-600' : percent >= 70 ? 'bg-amber-500' : 'bg-brand-600'
  const track = percent >= 90 ? 'bg-red-100' : percent >= 70 ? 'bg-amber-100' : 'bg-brand-100'
  return (
    <div
      className={`h-2 overflow-hidden rounded-full ${track}`}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
    >
      <div className={`h-full rounded-full ${tone}`} style={{ width: `${percent}%` }} />
    </div>
  )
}

function SyncSources({ sync, onStarted }) {
  const [starting, setStarting] = useState(null)
  const [message, setMessage] = useState(null)

  async function start(source) {
    setStarting(source.key)
    setMessage(null)
    try {
      await adminApi.startSync(source.key)
      setMessage({
        tone: 'success',
        text: `${source.label} sync started. Refresh to follow its progress.`,
      })
      onStarted()
    } catch (error) {
      setMessage({ tone: 'error', text: error.message })
    } finally {
      setStarting(null)
    }
  }

  const lastRun = (key) => sync.runs.find((run) => run.source === key)
  const quota = sync.quotas.samGov

  return (
    <Card
      title="Sources"
      description="Listings are synced on a schedule; a sync can also be started here."
    >
      {message && (
        <Alert tone={message.tone} className="mb-4">
          {message.text}
        </Alert>
      )}
      <ul className="divide-y divide-slate-100">
        {sync.sources.map((source) => {
          const run = lastRun(source.key)
          return (
            <li
              key={source.key}
              className="flex flex-wrap items-center justify-between gap-4 py-3 first:pt-0"
            >
              <div>
                <p className="font-medium text-slate-900">{source.label}</p>
                <p className="text-xs text-slate-500">
                  {source.configured
                    ? `Every ${source.intervalHours} hours`
                    : 'Not configured: add its API key to the server environment'}
                  {run && (
                    <>
                      {' · last run '}
                      {formatRelative(run.startedAt)} ({run.status})
                    </>
                  )}
                </p>
              </div>
              <Button
                variant="secondary"
                disabled={!source.configured || Boolean(starting)}
                loading={starting === source.key}
                onClick={() => start(source)}
              >
                Run sync now
              </Button>
            </li>
          )
        })}
      </ul>
      {quota && (
        <div className="mt-4 border-t border-slate-100 pt-4">
          <div className="mb-1.5 flex justify-between text-xs text-slate-600">
            <span>SAM.gov API requests today</span>
            <span>
              {formatCount(quota.used)} of {formatCount(quota.limit)}
            </span>
          </div>
          <Meter value={quota.used} max={quota.limit} label="SAM.gov requests used today" />
        </div>
      )}
    </Card>
  )
}

const runColumns = [
  {
    key: 'source',
    header: 'Source',
    render: (run) => SOURCE_LABELS[run.source] ?? run.source,
  },
  {
    key: 'trigger',
    header: 'Trigger',
    render: (run) => (run.trigger === 'manual' ? 'Manual' : 'Scheduled'),
  },
  {
    key: 'status',
    header: 'Status',
    render: (run) => (
      <span title={run.error ?? undefined}>
        <Badge tone={STATUS_TONES[run.status] ?? 'neutral'}>{run.status}</Badge>
      </span>
    ),
  },
  { key: 'startedAt', header: 'Started', render: (run) => formatDateTime(run.startedAt) },
  {
    key: 'duration',
    header: 'Duration',
    align: 'right',
    render: (run) =>
      run.finishedAt ? formatDuration(new Date(run.finishedAt) - new Date(run.startedAt)) : '—',
  },
  { key: 'fetched', header: 'Fetched', align: 'right', render: (run) => formatCount(run.fetched) },
  {
    key: 'upserted',
    header: 'New or updated',
    align: 'right',
    render: (run) => formatCount(run.upserted),
  },
  { key: 'closed', header: 'Closed', align: 'right', render: (run) => formatCount(run.closed) },
  {
    key: 'error',
    header: 'Error',
    render: (run) =>
      run.error ? (
        <span className="block max-w-xs truncate text-red-700" title={run.error}>
          {run.error}
        </span>
      ) : null,
  },
]

export default function AdminDataPage() {
  const request = useRequest(() => adminApi.data(), 'data')

  return (
    <AdminView request={request}>
      {({ opportunities: o, sync }) => (
        <div className="space-y-6">
          <div className="flex justify-end">
            <Button variant="secondary" onClick={request.reload} loading={request.loading}>
              Refresh
            </Button>
          </div>

          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatTile
              label="Open and forecasted"
              value={o.active}
              note={`${formatCount(o.total)} stored in total`}
            />
            <StatTile
              label="Ready for matching"
              value={o.embedded}
              note={`${o.active ? ((o.embedded / o.active) * 100).toFixed(1) : 0}% of open and forecasted`}
            />
            <StatTile
              label="Awaiting embedding"
              value={o.awaitingEmbedding}
              note="Embedded after the next sync"
            />
            <StatTile label="Cached AI analyses" value={o.analyses} note="Shared by all users" />
          </div>

          <Card title="Listings by status">
            <DataTable
              rowKey={(row) => row.type}
              rows={o.types}
              columns={[
                { key: 'type', header: 'Type', render: (row) => TYPE_LABELS[row.type] ?? row.type },
                {
                  key: 'open',
                  header: 'Open',
                  align: 'right',
                  render: (row) => formatCount(row.open),
                },
                {
                  key: 'forecasted',
                  header: 'Forecasted',
                  align: 'right',
                  render: (row) => formatCount(row.forecasted),
                },
                {
                  key: 'closed',
                  header: 'Closed',
                  align: 'right',
                  render: (row) => formatCount(row.closed),
                },
              ]}
              empty="No listings stored yet."
            />
            {o.pastDeadline > 0 && (
              <p className="mt-3 text-xs text-slate-500">
                {formatCount(o.pastDeadline)} open listings are past their deadline and will be
                closed by the next sync. Searches already treat them as closed.
              </p>
            )}
          </Card>

          <SyncSources sync={sync} onStarted={request.reload} />

          <Card title="Recent sync runs">
            <DataTable columns={runColumns} rows={sync.runs} empty="No sync runs yet." />
          </Card>
        </div>
      )}
    </AdminView>
  )
}
