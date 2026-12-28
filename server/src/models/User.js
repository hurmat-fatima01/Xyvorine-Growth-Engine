import mongoose from 'mongoose'
import { toJSONPlugin } from './plugins/toJSON.js'

export const USER_ROLES = ['user', 'admin']

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
    },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: USER_ROLES, default: 'user', index: true },
    passwordChangedAt: { type: Date },
    lastLoginAt: { type: Date },
    // Set by an administrator; a disabled account cannot sign in and its sessions stop working.
    disabledAt: { type: Date },
  },
  { timestamps: true },
)

userSchema.index({ createdAt: -1 })
userSchema.plugin(toJSONPlugin, { hide: ['passwordHash', 'passwordChangedAt'] })

export const User = mongoose.model('User', userSchema)
