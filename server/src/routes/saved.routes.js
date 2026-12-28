import { Router } from 'express'
import * as saved from '../controllers/saved.controller.js'
import { requireAuth } from '../middleware/auth.js'
import { validateParams, validateQuery } from '../middleware/validate.js'
import { opportunityIdSchema } from '../validators/opportunity.schemas.js'
import { savedQuerySchema } from '../validators/saved.schemas.js'

const router = Router()

// Saved listings are addressed by opportunity id, so saving and removing are idempotent.
router.use(requireAuth)
router.get('/', validateQuery(savedQuerySchema), saved.list)
router.put('/:id', validateParams(opportunityIdSchema), saved.save)
router.delete('/:id', validateParams(opportunityIdSchema), saved.remove)

export default router
