// Maps server validation details ({ path, message }) onto react-hook-form fields.
// Returns true when at least one field error was applied.
export function applyServerErrors(error, setError) {
  const details = Array.isArray(error?.details) ? error.details : []
  for (const { path, message } of details) {
    if (path) setError(path, { type: 'server', message })
  }
  return details.length > 0
}
