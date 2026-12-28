import { api } from './client.js'

// Ranking runs a vector search, which can take a while when the cache is cold.
const RECOMMENDATIONS_TIMEOUT_MS = 90_000

export const dashboardApi = {
  get: () => api.get('/dashboard').then((res) => res.data),
  recommendations: () =>
    api
      .get('/dashboard/recommendations', { timeout: RECOMMENDATIONS_TIMEOUT_MS })
      .then((res) => res.data),
}
