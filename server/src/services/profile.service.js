import { BusinessProfile } from '../models/BusinessProfile.js'

export function getProfile(userId) {
  return BusinessProfile.findOne({ user: userId })
}

export function upsertProfile(userId, data) {
  return BusinessProfile.findOneAndUpdate(
    { user: userId },
    { $set: data, $setOnInsert: { user: userId } },
    { upsert: true, returnDocument: 'after', runValidators: true },
  )
}
