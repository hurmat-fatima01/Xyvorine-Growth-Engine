import { Link, isRouteErrorResponse, useRouteError } from 'react-router'

// After a deployment, an open tab may ask for page files that no longer exist.
const isStaleBundle = (error) =>
  error instanceof TypeError && /dynamically imported module|import/i.test(error.message)

export default function RouteError() {
  const error = useRouteError()
  const stale = isStaleBundle(error)
  const notFound = isRouteErrorResponse(error) && error.status === 404

  return (
    <section className="mx-auto max-w-xl px-4 py-24 text-center">
      <p className="text-sm font-semibold text-brand-600">{notFound ? '404' : 'Error'}</p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
        {notFound
          ? 'Page not found'
          : stale
            ? 'A new version is available'
            : 'Something went wrong'}
      </h1>
      <p className="mt-4 text-slate-600">
        {stale
          ? 'Reload the page to continue with the latest version.'
          : 'The page could not be displayed. Reloading usually fixes this; if it keeps happening, try again later.'}
      </p>
      <div className="mt-8 flex justify-center gap-3">
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="inline-flex rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
        >
          Reload
        </button>
        <Link
          to="/"
          className="inline-flex rounded-md px-4 py-2 text-sm font-medium text-slate-700 ring-1 ring-slate-300 ring-inset hover:bg-slate-50"
        >
          Back to home
        </Link>
      </div>
    </section>
  )
}
