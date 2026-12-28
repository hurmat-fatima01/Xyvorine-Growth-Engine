import { api } from './client.js'

export const authApi = {
  me: () => api.get('/auth/me').then((res) => res.data.user),
  login: (credentials) => api.post('/auth/login', credentials).then((res) => res.data.user),
  register: (details) => api.post('/auth/register', details).then((res) => res.data.user),
  logout: () => api.post('/auth/logout'),
}

export const accountApi = {
  update: (changes) => api.patch('/account', changes).then((res) => res.data.user),
  changePassword: (passwords) => api.put('/account/password', passwords),
}
