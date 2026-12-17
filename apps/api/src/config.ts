import { z } from 'zod'

const configSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  WEB_ORIGIN: z.url().refine((value) => {
    const url = new URL(value)
    return ['http:', 'https:'].includes(url.protocol) && url.origin === value
  }, 'Use an HTTP(S) origin without a path or trailing slash.'),
  MONGODB_URI: z.string().regex(/^mongodb(?:\+srv)?:\/\/.+/, 'Use a MongoDB connection string.'),
  ALLOWED_TARGET_ORIGINS: z.string().default(''),
  DATA_ENCRYPTION_KEY: z.string().regex(/^[0-9a-f]{64}$/i, 'Use 32 random bytes encoded as hex.').optional(),
  SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(720).default(168),
  RAILWAY_ENVIRONMENT_ID: z.string().min(1).optional(),
}).refine((settings) => settings.NODE_ENV !== 'production' || settings.WEB_ORIGIN.startsWith('https://'), {
  path: ['WEB_ORIGIN'],
  message: 'Production requires an HTTPS origin.',
})

const production = process.env.NODE_ENV === 'production'
const railwayDomain = process.env.RAILWAY_PUBLIC_DOMAIN

export const config = configSchema.parse({
  ...process.env,
  WEB_ORIGIN: process.env.WEB_ORIGIN ?? (production && railwayDomain ? 'https://' + railwayDomain : production ? undefined : 'http://localhost:5173'),
  MONGODB_URI: process.env.MONGODB_URI ?? (production ? undefined : 'mongodb://127.0.0.1:27017/apiwatch'),
})
