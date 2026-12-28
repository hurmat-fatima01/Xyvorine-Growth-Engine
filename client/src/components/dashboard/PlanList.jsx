import { Link } from 'react-router'
import DueDate from '../opportunities/DueDate.jsx'
import Card from '../ui/Card.jsx'
import ProgressMeter from '../ui/ProgressMeter.jsx'
import EmptyState from './EmptyState.jsx'

export default function PlanList({ plans }) {
  return (
    <Card
      id="plans"
      title="Action plans"
      description="Recently updated plans and what comes next."
      className="scroll-mt-6"
    >
      {plans.items.length ? (
        <ul className="divide-y divide-slate-100">
          {plans.items.map((plan) => (
            <li key={plan.id} className="py-3 first:pt-0 last:pb-0">
              <Link
                to={`/opportunities/${plan.opportunity.id}#plan`}
                className="block truncate text-sm font-medium text-slate-900 hover:text-brand-700"
                title={plan.opportunity.title}
              >
                {plan.opportunity.title}
              </Link>
              {plan.total ? (
                <>
                  <ProgressMeter value={plan.completed} max={plan.total} className="mt-2" />
                  <p className="mt-1 truncate text-xs text-slate-600">
                    {plan.next ? (
                      <>
                        Next: {plan.next.title}
                        {plan.next.dueDate && (
                          <>
                            {' · '}
                            <DueDate task={plan.next} />
                          </>
                        )}
                      </>
                    ) : (
                      'All tasks done'
                    )}
                  </p>
                </>
              ) : (
                <p className="mt-1 text-xs text-slate-500">No tasks yet</p>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState>
          Create an action plan from any opportunity's page to track the steps to apply.
        </EmptyState>
      )}
    </Card>
  )
}
