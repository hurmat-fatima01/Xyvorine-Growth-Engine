import { z } from 'zod'
import { BUSINESS_SIZES } from '../models/BusinessProfile.js'

const text = (max) => z.string().trim().max(max)

const tagList = (maxItems, maxLength = 100) =>
  z
    .array(text(maxLength).min(1))
    .max(maxItems)
    .transform((items) => [...new Set(items)])

export const businessProfileSchema = z.object({
  businessName: text(200).min(1, 'Business name is required'),
  industry: text(120).min(1, 'Industry is required'),
  description: text(5000).optional().default(''),
  productsAndServices: tagList(30).default([]),
  location: z
    .object({
      city: text(100).optional().default(''),
      state: text(100).optional().default(''),
      country: text(100).optional().default('United States'),
      postalCode: text(20).optional().default(''),
    })
    .default({}),
  size: z.enum(BUSINESS_SIZES).nullable().default(null),
  certifications: tagList(20).default([]),
  areasOfInterest: tagList(30).default([]),
  capabilities: tagList(30, 200).default([]),
  naicsCodes: z
    .array(
      z
        .string()
        .trim()
        .regex(/^\d{2,6}$/, 'NAICS codes are 2 to 6 digits'),
    )
    .max(20)
    .transform((items) => [...new Set(items)])
    .default([]),
})
