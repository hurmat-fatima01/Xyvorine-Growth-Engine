import mongoose from 'mongoose'
import { toJSONPlugin } from './plugins/toJSON.js'

export const TASK_CATEGORIES = [
  'eligibility',
  'registration',
  'documents',
  'preparation',
  'submission',
]
export const TASK_ORIGINS = ['ai', 'user']

const taskSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    plan: { type: mongoose.Schema.Types.ObjectId, ref: 'ActionPlan', required: true },
    opportunity: { type: mongoose.Schema.Types.ObjectId, ref: 'Opportunity', required: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    details: { type: String, trim: true, maxlength: 2000 },
    category: { type: String, enum: TASK_CATEGORIES },
    dueDate: Date,
    completedAt: Date,
    origin: { type: String, enum: TASK_ORIGINS, required: true },
    position: { type: Number, required: true },
    sources: { type: [Number], default: [] },
  },
  { timestamps: true },
)

taskSchema.index({ plan: 1, position: 1 })
// Pending tasks across all plans, soonest first, for the dashboard.
taskSchema.index({ user: 1, completedAt: 1, dueDate: 1 })
taskSchema.plugin(toJSONPlugin)

export const Task = mongoose.model('Task', taskSchema)
