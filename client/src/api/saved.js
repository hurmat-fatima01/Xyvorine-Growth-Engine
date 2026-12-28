import { api } from './client.js'

export const savedApi = {
  list: (params) => api.get('/saved', { params }).then((res) => res.data),
  save: (opportunityId) => api.put(`/saved/${opportunityId}`).then((res) => res.data.saved),
  remove: (opportunityId) => api.delete(`/saved/${opportunityId}`),
}
