import { Router } from 'express'
import * as profile from '../controllers/profile.controller.js'
import { requireAuth } from '../middleware/auth.js'
import { validateBody } from '../middleware/validate.js'
import { businessProfileSchema } from '../validators/profile.schemas.js'

const router = Router()

router.use(requireAuth)
router.get('/', profile.getProfile)
router.put('/', validateBody(businessProfileSchema), profile.saveProfile)

export default router
