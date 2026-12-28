import { Router } from 'express'
import { z } from 'zod'
import * as admin from '../controllers/admin.controller.js'
import { requireAuth, requireRole } from '../middleware/auth.js'
import { validateParams } from '../middleware/validate.js'
import { OPPORTUNITY_SOURCES } from '../models/Opportunity.js'

const router = Router()

router.use(requireAuth, requireRole('admin'))
router.get('/sync', admin.syncStatus)
router.post(
  '/sync/:source',
  validateParams(z.object({ source: z.enum(OPPORTUNITY_SOURCES) })),
  admin.triggerSync,
)

export default router
