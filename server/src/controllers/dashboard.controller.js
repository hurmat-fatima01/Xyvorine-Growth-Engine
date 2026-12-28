import * as dashboardService from '../services/dashboard.service.js'

export async function getDashboard(req, res) {
  res.json({ data: await dashboardService.getDashboard(req.user.id) })
}

export async function getRecommendations(req, res) {
  res.json({ data: await dashboardService.getRecommendations(req.user.id) })
}
