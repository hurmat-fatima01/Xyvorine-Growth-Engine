import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { env } from '../config/env.js'
import * as opportunities from '../controllers/opportunity.controller.js'
import * as match from '../controllers/match.controller.js'
import * as opportunityAi from '../controllers/opportunityAi.controller.js'
import { requireAuth } from '../middleware/auth.js'
import { validateBody, validateParams, validateQuery } from '../middleware/validate.js'
import { opportunityIdSchema, searchQuerySchema } from '../validators/opportunity.schemas.js'
import { analysisRequestSchema, messageSchema } from '../validators/opportunityAi.schemas.js'
import { createTaskSchema, refreshSchema } from '../validators/plan.schemas.js'

const router = Router()

// AI calls are slow and billed per token, so they are limited per user rather than per IP.
const aiLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => req.user.id,
  skip: () => env.isTest,
  message: {
    error: {
      code: 'TOO_MANY_REQUESTS',
      message: 'You have reached the hourly limit for AI requests. Please try again later.',
    },
  },
})

const withId = validateParams(opportunityIdSchema)

router.use(requireAuth)
router.get('/', validateQuery(searchQuerySchema), opportunities.search)
router.get('/facets', opportunities.facets)
router.get('/searches/recent', opportunities.recentSearches)
router.get('/:id', withId, opportunities.getById)

router.get('/:id/analysis', withId, opportunityAi.getAnalysis)
router.post(
  '/:id/analysis',
  withId,
  aiLimiter,
  validateBody(analysisRequestSchema),
  opportunityAi.createAnalysis,
)
router.get('/:id/conversation', withId, opportunityAi.getConversation)
router.post(
  '/:id/conversation/messages',
  withId,
  aiLimiter,
  validateBody(messageSchema),
  opportunityAi.sendMessage,
)
router.delete('/:id/conversation', withId, opportunityAi.clearConversation)

router.get('/:id/match', withId, match.getMatch)
router.get('/:id/fit', withId, match.getFit)
router.post('/:id/fit', withId, aiLimiter, validateBody(refreshSchema), match.createFit)
router.get('/:id/plan', withId, match.getPlan)
router.post('/:id/plan', withId, aiLimiter, match.createPlan)
router.delete('/:id/plan', withId, match.deletePlan)
router.post('/:id/plan/tasks', withId, validateBody(createTaskSchema), match.addTask)

export default router
