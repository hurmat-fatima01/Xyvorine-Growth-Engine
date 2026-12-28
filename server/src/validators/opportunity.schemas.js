import { z } from 'zod'
import { OPPORTUNITY_TYPES } from '../models/Opportunity.js'

const optionalText = (max) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => value || undefined)

export const searchQuerySchema = z.object({
  q: optionalText(200),
  type: z.enum(OPPORTUNITY_TYPES).optional(),
  status: z.enum(['active', 'open', 'forecasted', 'closed', 'all']).default('active'),
  agency: optionalText(200),
  naics: z
    .string()
    .trim()
    .regex(/^\d{2,6}$/, 'NAICS codes are 2 to 6 digits')
    .optional(),
  state: optionalText(100),
  closingWithinDays: z.coerce.number().int().min(1).max(365).optional(),
  postedWithinDays: z.coerce.number().int().min(1).max(365).optional(),
  forProfile: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => value === 'true'),
  sort: z.enum(['relevance', 'deadline', 'newest']).optional(),
  page: z.coerce.number().int().min(1).max(500).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
})

export const opportunityIdSchema = z.object({
  id: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid opportunity id'),
})
