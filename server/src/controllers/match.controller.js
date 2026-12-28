import * as actionPlans from '../services/actionPlan.service.js'
import * as fits from '../services/fit.service.js'
import { matchOpportunity } from '../services/matching.service.js'
import { getOpportunity } from '../services/opportunity.service.js'

export async function getMatch(req, res) {
  const match = await matchOpportunity(req.valid.params.id, req.user.id)
  res.json({ data: { match } })
}

export async function getFit(req, res) {
  const fit = await fits.getFit(req.user.id, req.valid.params.id)
  res.json({ data: { fit } })
}

export async function createFit(req, res) {
  const fit = await fits.assessFit(req.user.id, req.valid.params.id, {
    requestId: req.id,
    refresh: req.body.refresh,
  })
  res.json({ data: { fit } })
}

export async function getPlan(req, res) {
  const result = await actionPlans.getPlan(req.user.id, req.valid.params.id)
  res.json({ data: { plan: result?.plan ?? null, tasks: result?.tasks ?? [] } })
}

export async function createPlan(req, res) {
  const { plan, tasks } = await actionPlans.generatePlan(req.user.id, req.valid.params.id, {
    requestId: req.id,
  })
  res.json({ data: { plan, tasks } })
}

export async function deletePlan(req, res) {
  await actionPlans.deletePlan(req.user.id, req.valid.params.id)
  res.status(204).end()
}

export async function addTask(req, res) {
  // Confirms the opportunity exists before a plan is created for it.
  await getOpportunity(req.valid.params.id)
  const task = await actionPlans.addTask(req.user.id, req.valid.params.id, req.body)
  res.status(201).json({ data: { task } })
}

export async function updateTask(req, res) {
  const task = await actionPlans.updateTask(req.user.id, req.valid.params.taskId, req.body)
  res.json({ data: { task } })
}

export async function deleteTask(req, res) {
  await actionPlans.deleteTask(req.user.id, req.valid.params.taskId)
  res.status(204).end()
}
