import { logger } from '../lib/logger.js'
import { AiUsage } from '../models/AiUsage.js'

export async function recordAiUsage({ userId, opportunityId, operation, startedAt, usage, error }) {
  const models = (usage ?? []).map(({ model, inputTokens, outputTokens, calls }) => ({
    model,
    inputTokens,
    outputTokens,
    calls,
  }))
  try {
    await AiUsage.create({
      user: userId,
      opportunity: opportunityId,
      operation,
      status: error ? 'failed' : 'succeeded',
      errorCode: error?.code,
      models,
      inputTokens: models.reduce((sum, m) => sum + (m.inputTokens ?? 0), 0),
      outputTokens: models.reduce((sum, m) => sum + (m.outputTokens ?? 0), 0),
      durationMs: Date.now() - startedAt,
    })
  } catch (err) {
    // Usage tracking must never fail the user's request.
    logger.error({ err, operation }, 'Failed to record AI usage')
  }
}
