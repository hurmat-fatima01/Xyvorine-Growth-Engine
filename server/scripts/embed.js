import { connectDatabase, disconnectDatabase } from '../src/config/db.js'
import { logger } from '../src/lib/logger.js'
import { embedPendingOpportunities } from '../src/services/embedding.service.js'

// --all re-embeds every active opportunity, needed after changing the embedding model.
const force = process.argv.includes('--all')

await connectDatabase()
let failed = false
try {
  const summary = await embedPendingOpportunities({ force })
  logger.info(summary, 'Embedding run finished')
} catch (err) {
  console.error(err.message)
  failed = true
} finally {
  await disconnectDatabase()
}
process.exit(failed ? 1 : 0)
