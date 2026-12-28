import { z } from 'zod'

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5050),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),

  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
  MONGODB_DB_NAME: z.string().min(1).optional(),
  CLIENT_ORIGIN: z.url().default('http://localhost:5180'),
  // When set, the API also serves the built web app from this folder (e.g. ../client/dist).
  CLIENT_DIST_DIR: z
    .string()
    .trim()
    .optional()
    .transform((value) => value || undefined),

  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_EXPIRES_IN_DAYS: z.coerce.number().int().positive().default(7),
  COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).default('lax'),

  SYNC_ENABLED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
  SYNC_ENRICH_LIMIT: z.coerce.number().int().min(0).default(1500),
  SAM_API_KEY: z
    .string()
    .trim()
    .optional()
    .transform((value) => value || undefined),
  SAM_DAILY_REQUEST_LIMIT: z.coerce.number().int().positive().default(10),
  SAM_SYNC_LOOKBACK_DAYS: z.coerce.number().int().min(1).max(364).default(14),
  SAM_MAX_PAGES_PER_SYNC: z.coerce.number().int().min(1).default(6),

  AI_SERVICE_URL: z.url().default('http://localhost:8000'),
  AI_SERVICE_KEY: z.string().min(32, 'AI_SERVICE_KEY must be at least 32 characters'),
  AI_SERVICE_TIMEOUT_MS: z.coerce.number().int().positive().default(60_000),
})

const parsed = schema.safeParse(process.env)

if (!parsed.success) {
  console.error(`Invalid environment configuration:\n${z.prettifyError(parsed.error)}`)
  process.exit(1)
}

export const env = Object.freeze({
  ...parsed.data,
  isProduction: parsed.data.NODE_ENV === 'production',
  isTest: parsed.data.NODE_ENV === 'test',
})
