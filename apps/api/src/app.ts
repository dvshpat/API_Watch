import cookieParser from 'cookie-parser'
import express from 'express'
import helmet from 'helmet'
import mongoose from 'mongoose'
import { config } from './config'
import { handleError, HttpError } from './middleware/http'
import { createAuthRouter } from './modules/auth'
import { workspace } from './modules/workspace'

export async function createApp() {
  const app = express()
  app.disable('x-powered-by')
  app.use(helmet())
  app.get('/api/v1/health', (_request, response) => {
    const database = mongoose.connection.readyState === 1 ? 'connected' : 'unavailable'
    response.status(database === 'connected' ? 200 : 503).json({ database })
  })

  app.use('/api/v1', (request, response, next) => {
    response.set('Cache-Control', 'no-store')
    const origin = request.get('Origin')
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method) && origin !== config.WEB_ORIGIN) {
      next(new HttpError(403, 'Request origin is not allowed.'))
      return
    }
    next()
  })

  app.use('/api/v1', express.json({ limit: '16kb' }), cookieParser())
  app.use('/api/v1/auth', await createAuthRouter())
  app.use('/api/v1', workspace)
  app.use((_request, _response, next) => next(new HttpError(404, 'Route not found.')))
  app.use(handleError)
  return app
}

