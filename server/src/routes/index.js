import { Router } from 'express'
import accountRoutes from './account.routes.js'
import adminRoutes from './admin.routes.js'
import authRoutes from './auth.routes.js'
import dashboardRoutes from './dashboard.routes.js'
import healthRoutes from './health.routes.js'
import opportunityRoutes from './opportunity.routes.js'
import profileRoutes from './profile.routes.js'
import savedRoutes from './saved.routes.js'
import taskRoutes from './task.routes.js'

const router = Router()

router.use('/health', healthRoutes)
router.use('/auth', authRoutes)
router.use('/account', accountRoutes)
router.use('/profile', profileRoutes)
router.use('/opportunities', opportunityRoutes)
router.use('/tasks', taskRoutes)
router.use('/saved', savedRoutes)
router.use('/dashboard', dashboardRoutes)
router.use('/admin', adminRoutes)

export default router
