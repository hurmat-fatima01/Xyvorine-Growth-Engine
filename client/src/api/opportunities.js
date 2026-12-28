import { api } from './client.js'

// The first AI request for an opportunity also downloads and indexes its documents.
const AI_TIMEOUT_MS = 250_000

export const opportunitiesApi = {
  search: (params) => api.get('/opportunities', { params }).then((res) => res.data),
  facets: () => api.get('/opportunities/facets').then((res) => res.data),
  get: (id) => api.get(`/opportunities/${id}`).then((res) => res.data.opportunity),
  recentSearches: () => api.get('/opportunities/searches/recent').then((res) => res.data.searches),

  analysis: (id) => api.get(`/opportunities/${id}/analysis`).then((res) => res.data.analysis),
  analyze: (id, { refresh = false } = {}) =>
    api
      .post(`/opportunities/${id}/analysis`, { refresh }, { timeout: AI_TIMEOUT_MS })
      .then((res) => res.data.analysis),
  conversation: (id) =>
    api.get(`/opportunities/${id}/conversation`).then((res) => res.data.messages),
  ask: (id, content) =>
    api
      .post(`/opportunities/${id}/conversation/messages`, { content }, { timeout: AI_TIMEOUT_MS })
      .then((res) => res.data.messages),
  clearConversation: (id) => api.delete(`/opportunities/${id}/conversation`),

  match: (id) => api.get(`/opportunities/${id}/match`).then((res) => res.data.match),
  fit: (id) => api.get(`/opportunities/${id}/fit`).then((res) => res.data.fit),
  assessFit: (id, { refresh = false } = {}) =>
    api
      .post(`/opportunities/${id}/fit`, { refresh }, { timeout: AI_TIMEOUT_MS })
      .then((res) => res.data.fit),

  plan: (id) => api.get(`/opportunities/${id}/plan`).then((res) => res.data),
  createPlan: (id) =>
    api.post(`/opportunities/${id}/plan`, {}, { timeout: AI_TIMEOUT_MS }).then((res) => res.data),
  deletePlan: (id) => api.delete(`/opportunities/${id}/plan`),
  addTask: (id, task) =>
    api.post(`/opportunities/${id}/plan/tasks`, task).then((res) => res.data.task),
}

export const tasksApi = {
  update: (taskId, changes) => api.patch(`/tasks/${taskId}`, changes).then((res) => res.data.task),
  remove: (taskId) => api.delete(`/tasks/${taskId}`),
}
