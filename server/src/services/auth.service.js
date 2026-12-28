import bcrypt from 'bcryptjs'
import { AppError } from '../lib/AppError.js'
import { User } from '../models/User.js'

const BCRYPT_ROUNDS = 12

// Compared against when the email is unknown, so response time does not reveal whether an account exists.
const DUMMY_HASH = bcrypt.hashSync('timing-equalizer-password', BCRYPT_ROUNDS)

export async function registerUser({ name, email, password }) {
  const exists = await User.exists({ email })
  if (exists) throw AppError.conflict('An account with this email already exists')

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS)
  return User.create({ name, email, passwordHash, lastLoginAt: new Date() })
}

export async function authenticateUser({ email, password }) {
  const user = await User.findOne({ email }).select('+passwordHash')
  const valid = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH)

  if (!user || !valid) throw AppError.unauthorized('Invalid email or password')
  // Checked after the password so the response does not reveal which accounts exist.
  if (user.disabledAt) throw AppError.forbidden('This account has been disabled.')

  user.lastLoginAt = new Date()
  await user.save()
  return user
}

export async function changePassword(userId, { currentPassword, newPassword }) {
  const user = await User.findById(userId).select('+passwordHash')
  if (!user) throw AppError.unauthorized()

  const valid = await bcrypt.compare(currentPassword, user.passwordHash)
  if (!valid) throw AppError.badRequest('Current password is incorrect')

  user.passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS)
  user.passwordChangedAt = new Date()
  await user.save()
  return user
}
