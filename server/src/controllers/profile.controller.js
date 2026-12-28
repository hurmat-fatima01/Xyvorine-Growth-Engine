import * as profileService from '../services/profile.service.js'

export async function getProfile(req, res) {
  const profile = await profileService.getProfile(req.user.id)
  res.json({ data: { profile } })
}

export async function saveProfile(req, res) {
  const profile = await profileService.upsertProfile(req.user.id, req.body)
  res.json({ data: { profile } })
}
