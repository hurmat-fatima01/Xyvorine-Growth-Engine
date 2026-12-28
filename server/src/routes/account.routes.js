import { Router } from 'express'
import * as account from '../controllers/account.controller.js'
import { requireAuth } from '../middleware/auth.js'
import { validateBody } from '../middleware/validate.js'
import { changePasswordSchema, updateAccountSchema } from '../validators/auth.schemas.js'

const router = Router()

router.use(requireAuth)
router.patch('/', validateBody(updateAccountSchema), account.updateAccount)
router.put('/password', validateBody(changePasswordSchema), account.changePassword)

export default router
