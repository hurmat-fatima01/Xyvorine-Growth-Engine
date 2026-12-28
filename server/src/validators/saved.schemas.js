import { z } from 'zod'

export const savedQuerySchema = z.object({
  sort: z.enum(['deadline', 'recent']).default('deadline'),
  page: z.coerce.number().int().min(1).max(500).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
})
