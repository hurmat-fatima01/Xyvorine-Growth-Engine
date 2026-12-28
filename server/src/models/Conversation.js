import mongoose from 'mongoose'
import { toJSONPlugin } from './plugins/toJSON.js'

export const MAX_STORED_MESSAGES = 200

const messageSchema = new mongoose.Schema(
  {
    role: { type: String, enum: ['user', 'assistant'], required: true },
    content: { type: String, required: true },
    sources: { type: [mongoose.Schema.Types.Mixed], default: [] },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: true },
)
messageSchema.plugin(toJSONPlugin)

const conversationSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    opportunity: { type: mongoose.Schema.Types.ObjectId, ref: 'Opportunity', required: true },
    messages: { type: [messageSchema], default: [] },
  },
  { timestamps: true },
)

conversationSchema.index({ user: 1, opportunity: 1 }, { unique: true })
conversationSchema.index({ user: 1, updatedAt: -1 })
conversationSchema.plugin(toJSONPlugin)

export const Conversation = mongoose.model('Conversation', conversationSchema)
