import { Router } from 'express'
import * as dashboard from '../controllers/dashboard.controller.js'
import { requireAuth } from '../middleware/auth.js'

const router = Router()

router.use(requireAuth)
router.get('/', dashboard.getDashboard)
// Separate from the summary because ranking is slow and should not hold up the rest of the page.
router.get('/recommendations', dashboard.getRecommendations)

export default router
