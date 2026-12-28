import * as opportunityAi from '../services/opportunityAi.service.js'

export async function getAnalysis(req, res) {
  const analysis = await opportunityAi.getAnalysis(req.valid.params.id)
  res.json({ data: { analysis } })
}

export async function createAnalysis(req, res) {
  const analysis = await opportunityAi.generateAnalysis(req.valid.params.id, {
    userId: req.user.id,
    requestId: req.id,
    refresh: req.body.refresh,
  })
  res.json({ data: { analysis } })
}

export async function getConversation(req, res) {
  const messages = await opportunityAi.getConversation(req.user.id, req.valid.params.id)
  res.json({ data: { messages } })
}

export async function sendMessage(req, res) {
  const messages = await opportunityAi.sendMessage(
    req.user.id,
    req.valid.params.id,
    req.body.content,
    { requestId: req.id },
  )
  res.status(201).json({ data: { messages } })
}

export async function clearConversation(req, res) {
  await opportunityAi.clearConversation(req.user.id, req.valid.params.id)
  res.status(204).end()
}
