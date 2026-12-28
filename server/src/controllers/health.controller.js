import { isDatabaseConnected } from '../config/db.js'
import { aiService } from '../services/aiService.js'

export function liveness(req, res) {
  res.json({ data: { status: 'ok', uptime: Math.round(process.uptime()) } })
}

export async function readiness(req, res) {
  const database = isDatabaseConnected() ? 'up' : 'down'
  const aiServiceStatus = await aiService
    .health()
    .then(() => 'up')
    .catch(() => 'down')

  const ready = database === 'up' && aiServiceStatus === 'up'

  res.status(ready ? 200 : 503).json({
    data: {
      status: ready ? 'ready' : 'degraded',
      checks: { database, aiService: aiServiceStatus },
    },
  })
}
