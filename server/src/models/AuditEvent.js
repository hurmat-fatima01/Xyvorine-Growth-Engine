import mongoose from 'mongoose'
import { toJSONPlugin } from './plugins/toJSON.js'

export const AUDIT_ACTIONS = ['user.role_changed', 'user.disabled', 'user.enabled', 'sync.started']

// Administrative changes, recorded with who made them.
const auditEventSchema = new mongoose.Schema(
  {
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    action: { type: String, enum: AUDIT_ACTIONS, required: true },
    targetUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    details: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
)

auditEventSchema.index({ createdAt: -1 })
auditEventSchema.plugin(toJSONPlugin)

export const AuditEvent = mongoose.model('AuditEvent', auditEventSchema)
