import { api } from './client.js'

export const profileApi = {
  get: () => api.get('/profile').then((res) => res.data.profile),
  save: (profile) => api.put('/profile', profile).then((res) => res.data.profile),
}
