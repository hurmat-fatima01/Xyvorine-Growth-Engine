import StatTile from '../ui/StatTile.jsx'

export default function StatTiles({ saved, plans, tasks }) {
  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      <StatTile label="Saved opportunities" value={saved.total} to="/saved" />
      <StatTile label="Action plans" value={plans.total} to="#plans" />
      <StatTile
        label="Pending tasks"
        value={tasks.total}
        to="#tasks"
        note={tasks.total > 0 ? `${tasks.dueThisWeek} due in the next 7 days` : undefined}
      />
      <StatTile
        label="Overdue tasks"
        value={tasks.overdue}
        to="#tasks"
        warning={tasks.overdue > 0}
        note={tasks.overdue > 0 ? 'Past their due date' : 'Nothing overdue'}
      />
    </div>
  )
}
