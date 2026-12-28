import Alert from '../ui/Alert.jsx'
import Spinner from '../ui/Spinner.jsx'

/**
 * Loading and error frame for admin pages. While a reload is in flight the previous figures stay
 * in place, dimmed, so the layout does not jump.
 */
export default function AdminView({ request, children }) {
  const { data, error, loading } = request
  if (!data && loading) {
    return (
      <div className="flex justify-center py-16">
        <Spinner className="size-6 text-brand-600" />
      </div>
    )
  }
  return (
    <>
      {error && (
        <Alert tone="error" className="mb-4">
          {error.message}
        </Alert>
      )}
      {data && (
        <div className={loading ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
          {children(data)}
        </div>
      )}
    </>
  )
}
