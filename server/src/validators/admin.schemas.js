import { z } from 'zod'
import { OPPORTUNITY_SOURCES } from '../models/Opportunity.js'
import { USER_ROLES } from '../models/User.js'

export const periodQuerySchema = z.object({
  days: z.coerce
    .number()
    .int()
    .refine((days) => [7, 30, 90].includes(days), 'Choose 7, 30 or 90 days')
    .default(30),
})

export const usersQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .max(100)
    .optional()
    .transform((value) => value || undefined),
  role: z.enum(USER_ROLES).optional(),
  status: z.enum(['active', 'disabled']).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
})

export const userIdSchema = z.object({
  userId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid user id'),
})

export const updateUserSchema = z
  .object({
    role: z.enum(USER_ROLES).optional(),
    disabled: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, 'Nothing to update')

export const syncSourceSchema = z.object({ source: z.enum(OPPORTUNITY_SOURCES) })
