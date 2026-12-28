import { connectDatabase, disconnectDatabase } from '../src/config/db.js'
import { configuredSources, getSource } from '../src/services/sources/index.js'
import { runSync } from '../src/services/sync.service.js'

const requested = process.argv[2]

if (requested && !getSource(requested)) {
  console.error(`Unknown source "${requested}". Use grants_gov or sam_gov.`)
  process.exit(1)
}

await connectDatabase()
let failed = false
try {
  const targets = requested ? [getSource(requested)] : configuredSources()
  for (const source of targets) {
    const run = await runSync(source.key, { trigger: 'manual' })
    if (run.status !== 'succeeded') failed = true
  }
} catch (err) {
  console.error(err.message)
  failed = true
} finally {
  await disconnectDatabase()
}
process.exit(failed ? 1 : 0)
