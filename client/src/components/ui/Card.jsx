import { cn } from '../../lib/cn.js'

export default function Card({ id, title, description, actions, className, children }) {
  return (
    <section
      id={id}
      className={cn('rounded-lg bg-white shadow-xs ring-1 ring-slate-200', className)}
    >
      {(title || actions) && (
        <header className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div>
            {title && <h2 className="text-base font-semibold text-slate-900">{title}</h2>}
            {description && <p className="mt-1 text-sm text-slate-500">{description}</p>}
          </div>
          {actions}
        </header>
      )}
      <div className="px-6 py-5">{children}</div>
    </section>
  )
}
