import { cn } from '../../lib/cn.js'

/**
 * A plain table. Columns: { key, header, render?, align? }. Numeric columns align right and use
 * tabular figures so values line up.
 */
export default function DataTable({ columns, rows, rowKey = (row) => row.id, empty }) {
  if (!rows.length) return <p className="text-sm text-slate-500">{empty}</p>
  return (
    <div className="-mx-6 overflow-x-auto">
      <table className="w-full min-w-max text-left text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-xs text-slate-500">
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={cn(
                  'px-6 py-2 font-medium first:pl-6',
                  column.align === 'right' && 'text-right',
                )}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((row) => (
            <tr key={rowKey(row)} className="align-top">
              {columns.map((column) => (
                <td
                  key={column.key}
                  className={cn(
                    'px-6 py-2.5 text-slate-700',
                    column.align === 'right' && 'text-right tabular-nums',
                  )}
                >
                  {column.render ? column.render(row) : row[column.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
