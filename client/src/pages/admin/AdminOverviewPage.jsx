import { adminApi } from '../../api/admin.js'
import AdminView from '../../components/admin/AdminView.jsx'
import { SOURCE_LABELS } from '../../components/admin/labels.js'
import PeriodSelect from '../../components/admin/PeriodSelect.jsx'
import { usePeriod } from '../../components/admin/usePeriod.js'
import DailyColumnChart from '../../components/charts/DailyColumnChart.jsx'
import Badge from '../../components/ui/Badge.jsx'
import Card from '../../components/ui/Card.jsx'
import StatTile from '../../components/ui/StatTile.jsx'
import { formatCount, formatRelative } from '../../lib/format.js'
import { useRequest } from '../../lib/useRequest.js'

const ADMIN_ACTIONS = {
  'user.role_changed': (event) =>
    `changed ${event.targetUser?.name ?? 'a user'} from ${event.details?.from} to ${event.details?.to}`,
  'user.disabled': (event) => `disabled ${event.targetUser?.name ?? 'a user'}`,
  'user.enabled': (event) => `enabled ${event.targetUser?.name ?? 'a user'}`,
  'sync.started': (event) =>
    `started a ${SOURCE_LABELS[event.details?.source] ?? event.details?.source} sync`,
}

const SYNC_TONES = { succeeded: 'green', failed: 'red', running: 'brand', skipped: 'neutral' }

function ActivityItem({ event }) {
  if (event.kind === 'signup') {
    return (
      <>
        <Badge tone="brand">Sign-up</Badge>
        <span className="min-w-0 truncate text-slate-700">
          <span className="font-medium text-slate-900">{event.user.name}</span> created an account
        </span>
      </>
    )
  }
  if (event.kind === 'admin') {
    const describe = ADMIN_ACTIONS[event.action]
    return (
      <>
        <Badge tone="violet">Admin</Badge>
        <span className="min-w-0 truncate text-slate-700">
          <span className="font-medium text-slate-900">{event.actor?.name ?? 'An admin'}</span>{' '}
          {describe ? describe(event) : event.action}
        </span>
      </>
    )
  }
  return (
    <>
      <Badge tone={SYNC_TONES[event.status] ?? 'neutral'}>Sync</Badge>
      <span className="min-w-0 truncate text-slate-700" title={event.error ?? undefined}>
        <span className="font-medium text-slate-900">{event.label}</span>{' '}
        {event.trigger === 'manual' ? 'manual' : 'scheduled'} sync {event.status}
        {event.status === 'succeeded' &&
          ` · ${formatCount(event.upserted)} updated, ${formatCount(event.closed)} closed`}
        {event.status === 'failed' && event.error && ` · ${event.error}`}
      </span>
    </>
  )
}

function Figure({ label, value }) {
  return (
    <div>
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="mt-0.5 text-lg font-semibold text-slate-900">{formatCount(value)}</dd>
    </div>
  )
}

export default function AdminOverviewPage() {
  const [days, setDays] = usePeriod()
  const request = useRequest(() => adminApi.overview(days), days)

  return (
    <div className="space-y-6">
      <PeriodSelect value={days} onChange={setDays} />

      <AdminView request={request}>
        {(data) => {
          const errorTotal = data.errors.requests + data.errors.ai + data.errors.sync
          return (
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                <StatTile
                  label="Users"
                  value={data.users.total}
                  to="/admin/users"
                  note={`${formatCount(data.users.new)} new · ${formatCount(data.users.active)} signed in`}
                />
                <StatTile
                  label="AI requests"
                  value={data.ai.requests}
                  to={`/admin/ai-usage?days=${days}`}
                  note={`${formatCount(data.ai.failed)} failed`}
                />
                <StatTile
                  label="AI tokens"
                  value={data.ai.inputTokens + data.ai.outputTokens}
                  to={`/admin/ai-usage?days=${days}`}
                  note={`${formatCount(data.ai.inputTokens)} in · ${formatCount(data.ai.outputTokens)} out`}
                />
                <StatTile
                  label="Errors"
                  value={errorTotal}
                  to={`/admin/errors?days=${days}`}
                  warning={errorTotal > 0}
                  note={`${data.errors.requests} server · ${data.errors.ai} AI · ${data.errors.sync} sync`}
                />
              </div>

              <Card
                title="AI requests per day"
                description="Every analysis, fit check, plan, assistant reply and embedding batch."
              >
                <DailyColumnChart
                  data={data.daily.map((row) => ({ ...row, value: row.requests }))}
                  valueLabel="Requests"
                  details={(row) => [
                    { label: 'failed', value: row.failed },
                    { label: 'tokens', value: (row.inputTokens ?? 0) + (row.outputTokens ?? 0) },
                    { label: 'sign-ups', value: row.signups },
                  ]}
                />
              </Card>

              <div className="grid items-start gap-6 lg:grid-cols-3">
                <Card title="Activity" description={`Last ${days} days`}>
                  <dl className="grid grid-cols-2 gap-4">
                    <Figure label="Searches" value={data.activity.searches} />
                    <Figure label="Listings saved" value={data.activity.saves} />
                    <Figure label="Tasks completed" value={data.activity.tasksCompleted} />
                    <Figure label="Business profiles" value={data.users.withProfile} />
                    <Figure label="Admins" value={data.users.admins} />
                    <Figure label="Disabled accounts" value={data.users.disabled} />
                  </dl>
                </Card>

                <Card title="Recent activity" className="lg:col-span-2">
                  {data.recent.length ? (
                    <ul className="divide-y divide-slate-100">
                      {data.recent.map((event, index) => (
                        <li
                          key={`${event.kind}-${event.at}-${index}`}
                          className="flex items-center gap-3 py-2 text-sm first:pt-0 last:pb-0"
                        >
                          <ActivityItem event={event} />
                          <span className="ml-auto shrink-0 text-xs text-slate-500">
                            {formatRelative(event.at)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-slate-500">No activity yet.</p>
                  )}
                </Card>
              </div>
            </div>
          )
        }}
      </AdminView>
    </div>
  )
}
