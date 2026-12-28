import { z } from 'zod'
import { TASK_CATEGORIES } from '../models/Task.js'

const dueDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a YYYY-MM-DD date')
  .transform((value) => new Date(`${value}T00:00:00.000Z`))
  .refine((value) => !Number.isNaN(value.getTime()), 'Invalid date')
  .nullable()

const title = z.string().trim().min(1, 'Enter a task').max(200)
const details = z.string().trim().max(2000)

export const createTaskSchema = z.object({
  title,
  details: details.optional(),
  category: z.enum(TASK_CATEGORIES).optional(),
  dueDate: dueDate.optional(),
})

export const updateTaskSchema = z
  .object({
    title: title.optional(),
    details: details.optional(),
    category: z.enum(TASK_CATEGORIES).nullable().optional(),
    dueDate: dueDate.optional(),
    completed: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, 'Nothing to update')

export const taskIdSchema = z.object({
  taskId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid task id'),
})

export const refreshSchema = z.object({ refresh: z.boolean().default(false) })
