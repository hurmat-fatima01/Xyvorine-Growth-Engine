import { api } from './client.js'

export const adminApi = {
  overview: (days) => api.get('/admin/overview', { params: { days } }).then((res) => res.data),
  aiUsage: (days) => api.get('/admin/ai-usage', { params: { days } }).then((res) => res.data),
  users: (params) => api.get('/admin/users', { params }).then((res) => res.data),
  updateUser: (userId, changes) =>
    api.patch(`/admin/users/${userId}`, changes).then((res) => res.data.user),
  data: () => api.get('/admin/data').then((res) => res.data),
  errors: (days) => api.get('/admin/errors', { params: { days } }).then((res) => res.data),
  startSync: (source) => api.post(`/admin/sync/${source}`).then((res) => res.data),
}
