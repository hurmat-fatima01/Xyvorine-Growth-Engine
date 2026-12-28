import { Link } from 'react-router'
import { useAuth } from '../auth/useAuth.js'

export default function HomePage() {
  const { user } = useAuth()

  return (
    <section className="mx-auto max-w-3xl px-4 py-24 text-center sm:px-6 lg:px-8">
      <h1 className="text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">
        Find and pursue government contracts and grants
      </h1>
      <p className="mt-6 text-lg leading-8 text-slate-600">
        Search federal contract and grant opportunities, understand their requirements, and build a
        clear plan to pursue the ones that fit your business.
      </p>
      <div className="mt-10 flex justify-center gap-3">
        {user ? (
          <Link
            to="/dashboard"
            className="rounded-md bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700"
          >
            Go to dashboard
          </Link>
        ) : (
          <>
            <Link
              to="/register"
              className="rounded-md bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700"
            >
              Create an account
            </Link>
            <Link
              to="/login"
              className="rounded-md px-5 py-2.5 text-sm font-semibold text-slate-700 ring-1 ring-slate-300 ring-inset hover:bg-white"
            >
              Sign in
            </Link>
          </>
        )}
      </div>
    </section>
  )
}
