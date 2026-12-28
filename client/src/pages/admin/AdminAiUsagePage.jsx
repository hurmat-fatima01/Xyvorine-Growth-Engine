import { adminApi } from '../../api/admin.js'
import AdminView from '../../components/admin/AdminView.jsx'
import DataTable from '../../components/admin/DataTable.jsx'
import { operationLabel } from '../../components/admin/labels.js'
import PeriodSelect from '../../components/admin/PeriodSelect.jsx'
import { usePeriod } from '../../components/admin/usePeriod.js'
import DailyColumnChart from '../../components/charts/DailyColumnChart.jsx'
import Card from '../../components/ui/Card.jsx'
import StatTile from '../../components/ui/StatTile.jsx'
import { formatCount, formatDuration } from '../../lib/format.js'
import { useRequest } from '../../lib/useRequest.js'

const percent = (part, whole) => (whole ? `${((part / whole) * 100).toFixed(1)}%` : '0%')

const tokenColumns = [
  {
    key: 'inputTokens',
    header: 'Input tokens',
    align: 'right',
    render: (row) => formatCount(row.inputTokens),
  },
  {
    key: 'outputTokens',
    header: 'Output tokens',
    align: 'right',
    render: (row) => formatCount(row.outputTokens),
  },
]

const operationColumns = [
  { key: 'operation', header: 'Operation', render: (row) => operationLabel(row.operation) },
  {
    key: 'requests',
    header: 'Requests',
    align: 'right',
    render: (row) => formatCount(row.requests),
  },
  {
    key: 'failed',
    header: 'Failed',
    align: 'right',
    render: (row) => `${formatCount(row.failed)} (${percent(row.failed, row.requests)})`,
  },
  ...tokenColumns,
  {
    key: 'averageMs',
    header: 'Average time',
    align: 'right',
    render: (row) => formatDuration(row.averageMs),
  },
]

const modelColumns = [
  { key: 'model', header: 'Model', render: (row) => <code className="text-xs">{row.model}</code> },
  { key: 'calls', header: 'Calls', align: 'right', render: (row) => formatCount(row.calls) },
  ...tokenColumns,
]

const userColumns = [
  {
    key: 'user',
    header: 'User',
    render: (row) => (
      <div>
        <p className="font-medium text-slate-900">{row.user.name}</p>
        {row.user.email && <p className="text-xs text-slate-500">{row.user.email}</p>}
      </div>
    ),
  },
  {
    key: 'requests',
    header: 'Requests',
    align: 'right',
    render: (row) => formatCount(row.requests),
  },
  ...tokenColumns,
]

export default function AdminAiUsagePage() {
  const [days, setDays] = usePeriod()
  const request = useRequest(() => adminApi.aiUsage(days), days)

  return (
    <div className="space-y-6">
      <PeriodSelect value={days} onChange={setDays} />

      <AdminView request={request}>
        {(data) => (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <StatTile
                label="Requests"
                value={data.totals.requests}
                note={`Average ${formatDuration(data.totals.averageMs)}`}
              />
              <StatTile
                label="Failed requests"
                value={data.totals.failed}
                warning={data.totals.failed > 0}
                note={`${percent(data.totals.failed, data.totals.requests)} of requests`}
              />
              <StatTile label="Input tokens" value={data.totals.inputTokens} />
              <StatTile label="Output tokens" value={data.totals.outputTokens} />
            </div>

            <Card
              title="Tokens per day"
              description="Tokens reported by Gemini for analyses, fit checks, action plans and the assistant. The embeddings API reports calls but not tokens."
            >
              <DailyColumnChart
                data={data.daily.map((row) => ({
                  ...row,
                  value: row.inputTokens + row.outputTokens,
                }))}
                valueLabel="Tokens"
                details={(row) => [
                  { label: 'input', value: row.inputTokens ?? 0 },
                  { label: 'output', value: row.outputTokens ?? 0 },
                  { label: 'requests', value: row.requests ?? 0 },
                ]}
              />
            </Card>

            <Card title="By operation">
              <DataTable
                columns={operationColumns}
                rows={data.byOperation}
                rowKey={(row) => row.operation}
                empty="No AI requests in this period."
              />
            </Card>

            <div className="grid items-start gap-6 lg:grid-cols-2">
              <Card title="By model">
                <DataTable
                  columns={modelColumns}
                  rows={data.byModel}
                  rowKey={(row) => row.model}
                  empty="No model calls in this period."
                />
              </Card>
              <Card
                title="Top users"
                description="By input tokens. Background embedding of new listings is not attributed to a user."
              >
                <DataTable
                  columns={userColumns}
                  rows={data.topUsers}
                  rowKey={(row) => row.user.id}
                  empty="No user requests in this period."
                />
              </Card>
            </div>

            <p className="text-xs text-slate-500">
              Costs depend on the Gemini pricing tier of the API key and are not estimated here.
            </p>
          </div>
        )}
      </AdminView>
    </div>
  )
}
