import * as savedService from '../services/saved.service.js'

export async function list(req, res) {
  res.json({ data: await savedService.listSaved(req.user.id, req.valid.query) })
}

export async function save(req, res) {
  const saved = await savedService.saveOpportunity(req.user.id, req.valid.params.id)
  res.json({ data: { saved: { opportunityId: req.valid.params.id, savedAt: saved.createdAt } } })
}

export async function remove(req, res) {
  await savedService.removeSaved(req.user.id, req.valid.params.id)
  res.status(204).end()
}
