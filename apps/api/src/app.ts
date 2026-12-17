import { access } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import cookieParser from 'cookie-parser'
import express from 'express'
import helmet from 'helmet'
import mongoose from 'mongoose'
import { config } from './config'
import { handleError, HttpError } from './middleware/http'
import { createAuthRouter } from './modules/auth'
import { workspace } from './modules/workspace'

const notFound: express.RequestHandler = (_request, _response, next) => next(new HttpError(404, 'Route not found.'))

export async function createApp() {
  const app = express()
  app.disable('x-powered-by')
  app.use(helmet())
  app.get('/api/v1/health', (_request, response) => {
    const database = mongoose.connection.readyState === 1 ? 'connected' : 'unavailable'
    response.set('Cache-Control', 'no-store').status(database === 'connected' ? 200 : 503).json({ database })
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

  app.use('/api/v1', express.json({ limit: '1mb' }), cookieParser())
  app.use('/api/v1/auth', await createAuthRouter())
  app.use('/api/v1', workspace)
  app.use('/api', notFound)

  if (config.NODE_ENV === 'production') {
    const web = fileURLToPath(new URL('../../web/dist/', import.meta.url))
    const index = join(web, 'index.html')
    await access(index)

    app.use('/assets', express.static(join(web, 'assets'), { immutable: true, maxAge: '1y', index: false, redirect: false }))
    app.use('/assets', notFound)
    app.use(express.static(web, { index: false, redirect: false }))
    app.get('/{*path}', (request, response, next) => {
      if (!request.accepts('html') || request.path.split('/').at(-1)?.includes('.')) {
        return next(new HttpError(404, 'Route not found.'))
      }
      response.sendFile(index, { headers: { 'Cache-Control': 'no-cache' } }, (error) => {
        if (error) next(error)
      })
    })
  }

  app.use(notFound)
  app.use(handleError)
  return app
}
