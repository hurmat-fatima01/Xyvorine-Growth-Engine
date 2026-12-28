import { z } from 'zod'

export const analysisRequestSchema = z.object({
  refresh: z.boolean().default(false),
})

export const messageSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, 'Enter a question')
    .max(2000, 'Questions can be at most 2,000 characters'),
})
