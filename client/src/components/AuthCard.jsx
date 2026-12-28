export default function AuthCard({ title, subtitle, footer, children }) {
  return (
    <div className="flex min-h-full flex-col justify-center px-4 py-16 sm:px-6">
      <div className="mx-auto w-full max-w-md">
        <h1 className="text-center text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
        {subtitle && <p className="mt-2 text-center text-sm text-slate-600">{subtitle}</p>}
        <div className="mt-8 rounded-lg bg-white px-6 py-8 shadow-xs ring-1 ring-slate-200 sm:px-10">
          {children}
        </div>
        {footer && <p className="mt-6 text-center text-sm text-slate-600">{footer}</p>}
      </div>
    </div>
  )
}
