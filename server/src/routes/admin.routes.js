import { Router } from 'express'
import * as admin from '../controllers/admin.controller.js'
import { requireAuth, requireRole } from '../middleware/auth.js'
import { validateBody, validateParams, validateQuery } from '../middleware/validate.js'
import {
  periodQuerySchema,
  syncSourceSchema,
  updateUserSchema,
  userIdSchema,
  usersQuerySchema,
} from '../validators/admin.schemas.js'

const router = Router()

router.use(requireAuth, requireRole('admin'))
router.get('/overview', validateQuery(periodQuerySchema), admin.overview)
router.get('/ai-usage', validateQuery(periodQuerySchema), admin.aiUsage)
router.get('/users', validateQuery(usersQuerySchema), admin.listUsers)
router.patch(
  '/users/:userId',
  validateParams(userIdSchema),
  validateBody(updateUserSchema),
  admin.updateUser,
)
router.get('/data', admin.data)
router.get('/errors', validateQuery(periodQuerySchema), admin.errors)
router.get('/sync', admin.syncStatus)
router.post('/sync/:source', validateParams(syncSourceSchema), admin.triggerSync)

export default router
