import { createHash, randomBytes } from 'node:crypto'
import { isIP } from 'node:net'
import { argon2id, hash, verify } from 'argon2'
import { Router, type RequestHandler, type Response } from 'express'
import { ipKeyGenerator, rateLimit } from 'express-rate-limit'
import type { Types } from 'mongoose'
import { loginSchema, registerSchema, type User } from '@apiwatch/shared'
import { config } from '../config'
import { SessionModel, UserModel } from '../db/models'
import { HttpError, userId } from '../middleware/http'

declare global {
  namespace Express {
    interface Request {
      userId?: Types.ObjectId
    }
  }
}

const secure = config.NODE_ENV === 'production'
const cookieName = secure ? '__Host-apiwatch-session' : 'apiwatch-session'
const cookieOptions = { httpOnly: true, secure, sameSite: 'lax', path: '/' } as const
const passwordOptions = { type: argon2id, memoryCost: 19 * 1024, timeCost: 2, parallelism: 1 }
const ttlMs = config.SESSION_TTL_HOURS * 60 * 60 * 1000
const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex')

function readToken(cookies: Record<string, unknown> | undefined) {
  const value = cookies?.[cookieName]
  return typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value) ? value : undefined
}

function userView(user: { _id: Types.ObjectId; email: string; displayName: string }): User {
  return { id: user._id.toString(), email: user.email, displayName: user.displayName }
}

async function startSession(response: Response, user: Types.ObjectId, previousToken?: string) {
  if (previousToken) await SessionModel.deleteOne({ tokenHash: tokenHash(previousToken) })
  const token = randomBytes(32).toString('base64url')
  await SessionModel.create({ userId: user, tokenHash: tokenHash(token), expiresAt: new Date(Date.now() + ttlMs) })
  response.cookie(cookieName, token, { ...cookieOptions, maxAge: ttlMs })
}

export const requireAuth: RequestHandler = async (request, _response, next) => {
  const token = readToken(request.cookies)
  if (!token) throw new HttpError(401, 'Sign in to continue.')
  const session = await SessionModel.findOne({
    tokenHash: tokenHash(token),
    expiresAt: { $gt: new Date() },
  }).lean()
  if (!session) throw new HttpError(401, 'Sign in to continue.')
  request.userId = session.userId
  next()
}

export async function createAuthRouter() {
  const router = Router()
  const dummyHash = await hash(randomBytes(32), passwordOptions)
  const limitAuth = rateLimit({
    windowMs: 60_000,
    limit: 10,
    keyGenerator: (request) => {
      // Railway's HTTP edge supplies the remote address. Other environments use the socket peer.
      const edgeAddress = config.RAILWAY_ENVIRONMENT_ID ? request.get('X-Real-IP') : undefined
      const address = edgeAddress && isIP(edgeAddress) ? edgeAddress : request.socket.remoteAddress
      return ipKeyGenerator(address ?? 'unknown')
    },
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { message: 'Too many attempts. Try again in a minute.' },
  })

  router.post('/register', limitAuth, async (request, response) => {
    const { email, displayName, password } = registerSchema.parse(request.body)
    try {
      const user = await UserModel.create({ email, displayName, passwordHash: await hash(password, passwordOptions) })
      await startSession(response, user._id, readToken(request.cookies))
      response.status(201).json(userView(user))
    } catch (error) {
      if (typeof error === 'object' && error && 'code' in error && error.code === 11000) {
        throw new HttpError(409, 'This email is already registered.')
      }
      throw error
    }
  })

  router.post('/login', limitAuth, async (request, response) => {
    const { email, password } = loginSchema.parse(request.body)
    const user = await UserModel.findOne({ email }).lean()
    const valid = await verify(user?.passwordHash ?? dummyHash, password)
    if (!user || !valid) throw new HttpError(401, 'Email or password is incorrect.')
    await startSession(response, user._id, readToken(request.cookies))
    response.json(userView(user))
  })

  router.post('/logout', async (request, response) => {
    const token = readToken(request.cookies)
    if (token) await SessionModel.deleteOne({ tokenHash: tokenHash(token) })
    response.clearCookie(cookieName, cookieOptions).sendStatus(204)
  })

  router.get('/me', requireAuth, async (request, response) => {
    const user = await UserModel.findById(userId(request)).lean()
    if (!user) throw new HttpError(401, 'Sign in to continue.')
    response.json(userView(user))
  })

  return router
}
