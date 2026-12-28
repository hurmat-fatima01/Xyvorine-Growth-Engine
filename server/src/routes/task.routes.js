import { Router } from 'express'
import * as match from '../controllers/match.controller.js'
import { requireAuth } from '../middleware/auth.js'
import { validateBody, validateParams } from '../middleware/validate.js'
import { taskIdSchema, updateTaskSchema } from '../validators/plan.schemas.js'

const router = Router()

router.use(requireAuth)
router.patch(
  '/:taskId',
  validateParams(taskIdSchema),
  validateBody(updateTaskSchema),
  match.updateTask,
)
router.delete('/:taskId', validateParams(taskIdSchema), match.deleteTask)

export default router
