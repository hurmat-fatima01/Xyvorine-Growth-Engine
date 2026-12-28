import mongoose from 'mongoose'
import { AppError } from '../lib/AppError.js'
import { DAY_MS, startOfTodayUtc } from '../lib/dates.js'
import { ActionPlan } from '../models/ActionPlan.js'
import { BusinessProfile } from '../models/BusinessProfile.js'
import { Task } from '../models/Task.js'
import { aiService } from './aiService.js'
import { FAR_FUTURE, getOpportunity } from './opportunity.service.js'
import { toAiOpportunity, toAiProfile, tracked } from './opportunityAi.service.js'

const PLAN_TIMEOUT_MS = 240_000

/**
 * Due date for a task scheduled a number of days before the deadline. Tasks that should already
 * have been done are due today; without a future deadline there is no due date.
 */
export function dueDateFor(closeDate, daysBeforeDeadline, today = startOfTodayUtc()) {
  if (!closeDate || daysBeforeDeadline === null || daysBeforeDeadline === undefined) return null
  const close = new Date(closeDate)
  const deadline = new Date(
    Date.UTC(close.getUTCFullYear(), close.getUTCMonth(), close.getUTCDate()),
  )
  if (deadline < today) return null
  const due = new Date(deadline.getTime() - daysBeforeDeadline * DAY_MS)
  return due < today ? today : due
}

async function planWithTasks(plan) {
  if (!plan) return null
  const tasks = await Task.find({ plan: plan._id }).sort({ position: 1, _id: 1 })
  return { plan, tasks }
}

export async function getPlan(userId, opportunityId) {
  return planWithTasks(await ActionPlan.findOne({ user: userId, opportunity: opportunityId }))
}

const inFlight = new Map()

/**
 * Generates the plan's AI tasks. Regenerating replaces unfinished AI tasks only: completed tasks
 * and tasks the user wrote are kept, completed ones first.
 */
export async function generatePlan(userId, opportunityId, { requestId }) {
  const key = `${userId}:${opportunityId}`
  if (inFlight.has(key)) return inFlight.get(key)

  const pending = (async () => {
    const [opportunity, profile, kept] = await Promise.all([
      getOpportunity(opportunityId),
      BusinessProfile.findOne({ user: userId }),
      Task.find({
        user: userId,
        opportunity: opportunityId,
        $or: [{ completedAt: { $ne: null } }, { origin: 'user' }],
      })
        .sort({ position: 1 })
        .select('title'),
    ])
    const data = await tracked('plan', { userId, opportunityId }, async () => {
      const response = await aiService.request(`/v1/opportunities/${opportunityId}/action-plan`, {
        method: 'POST',
        body: {
          opportunity: toAiOpportunity(opportunity),
          profile: toAiProfile(profile),
          // So a regenerated plan does not suggest these again in different words.
          existingTasks: kept.map((task) => task.title),
        },
        requestId,
        timeoutMs: PLAN_TIMEOUT_MS,
      })
      return response.data
    })

    const plan = await ActionPlan.findOneAndUpdate(
      { user: userId, opportunity: opportunityId },
      {
        $set: {
          sources: data.sources,
          model: data.usage?.findLast((entry) => entry.outputTokens > 0)?.model,
          generatedAt: new Date(),
        },
      },
      { upsert: true, returnDocument: 'after' },
    )

    const existing = await Task.find({ plan: plan._id }).sort({ position: 1, _id: 1 })
    const completed = existing.filter((task) => task.completedAt)
    const own = existing.filter((task) => !task.completedAt && task.origin === 'user')
    const done = new Set(completed.map((task) => task.title.toLowerCase()))
    const fresh = data.tasks.filter((task) => !done.has(task.title.toLowerCase()))

    await Task.deleteMany({ plan: plan._id, origin: 'ai', completedAt: null })
    const ordered = [
      ...completed.map((task) => ({ id: task._id })),
      ...fresh.map((task) => ({ task })),
      ...own.map((task) => ({ id: task._id })),
    ]
    if (ordered.length) {
      await Task.bulkWrite(
        ordered.map((entry, position) =>
          entry.id
            ? { updateOne: { filter: { _id: entry.id }, update: { $set: { position } } } }
            : {
                insertOne: {
                  document: {
                    user: userId,
                    plan: plan._id,
                    opportunity: opportunityId,
                    title: entry.task.title.slice(0, 200),
                    details: entry.task.details?.slice(0, 2000),
                    category: entry.task.category,
                    dueDate: dueDateFor(opportunity.closeDate, entry.task.daysBeforeDeadline),
                    origin: 'ai',
                    position,
                    sources: entry.task.sources,
                  },
                },
              },
        ),
      )
    }
    return planWithTasks(plan)
  })()

  inFlight.set(key, pending)
  try {
    return await pending
  } finally {
    inFlight.delete(key)
  }
}

/**
 * Progress of the user's plans for the given opportunities, keyed by opportunity id: task counts
 * and the next unfinished task, soonest due first.
 */
export async function planSummaries(userId, opportunityIds) {
  if (!opportunityIds.length) return new Map()
  const user = new mongoose.Types.ObjectId(String(userId))
  const ids = opportunityIds.map((id) => new mongoose.Types.ObjectId(String(id)))
  const [plans, progress] = await Promise.all([
    ActionPlan.find({ user, opportunity: { $in: ids } })
      .select({ opportunity: 1, updatedAt: 1 })
      .lean(),
    Task.aggregate([
      { $match: { user, opportunity: { $in: ids } } },
      {
        $addFields: {
          done: { $cond: [{ $ifNull: ['$completedAt', false] }, 1, 0] },
          dueSort: { $ifNull: ['$dueDate', FAR_FUTURE] },
        },
      },
      { $sort: { done: 1, dueSort: 1, position: 1, _id: 1 } },
      {
        $group: {
          _id: '$opportunity',
          total: { $sum: 1 },
          completed: { $sum: '$done' },
          first: { $first: { id: { $toString: '$_id' }, title: '$title', dueDate: '$dueDate' } },
        },
      },
    ]),
  ])

  const byOpportunity = new Map(progress.map((row) => [String(row._id), row]))
  return new Map(
    plans.map((plan) => {
      const row = byOpportunity.get(String(plan.opportunity))
      const total = row?.total ?? 0
      const completed = row?.completed ?? 0
      return [
        String(plan.opportunity),
        {
          id: String(plan._id),
          total,
          completed,
          next: completed < total ? { ...row.first, dueDate: row.first.dueDate ?? null } : null,
          updatedAt: plan.updatedAt,
        },
      ]
    }),
  )
}

export async function deletePlan(userId, opportunityId) {
  const plan = await ActionPlan.findOneAndDelete({ user: userId, opportunity: opportunityId })
  if (plan) await Task.deleteMany({ plan: plan._id })
}

export async function addTask(userId, opportunityId, input) {
  const plan = await ActionPlan.findOneAndUpdate(
    { user: userId, opportunity: opportunityId },
    { $setOnInsert: { user: userId, opportunity: opportunityId } },
    { upsert: true, returnDocument: 'after' },
  )
  const last = await Task.findOne({ plan: plan._id }).sort({ position: -1 })
  return Task.create({
    ...input,
    user: userId,
    plan: plan._id,
    opportunity: opportunityId,
    origin: 'user',
    position: (last?.position ?? -1) + 1,
  })
}

async function ownTask(userId, taskId) {
  const task = await Task.findOne({ _id: taskId, user: userId })
  if (!task) throw AppError.notFound('Task not found')
  return task
}

export async function updateTask(userId, taskId, changes) {
  const task = await ownTask(userId, taskId)
  const { completed, ...fields } = changes
  task.set(fields)
  if (completed !== undefined)
    task.completedAt = completed ? (task.completedAt ?? new Date()) : null
  await task.save()
  await ActionPlan.updateOne({ _id: task.plan }, { $currentDate: { updatedAt: true } })
  return task
}

export async function deleteTask(userId, taskId) {
  const task = await ownTask(userId, taskId)
  await task.deleteOne()
}
