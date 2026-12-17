import { loadEnvFile } from 'node:process'
import { ZodError } from 'zod'

try {
  loadEnvFile(new URL('../../../.env', import.meta.url))
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
}

const { default: mongoose } = await import('mongoose')

try {
  const { config } = await import('./config')
  const { UserModel, SessionModel, ProjectModel, EndpointModel, ExecutionModel } = await import('./db/models')
  const { createApp } = await import('./app')
  const app = await createApp()
  await mongoose.connect(config.MONGODB_URI, { serverSelectionTimeoutMS: config.NODE_ENV === 'production' ? 15_000 : 5_000 })
  await Promise.all([UserModel, SessionModel, ProjectModel, EndpointModel, ExecutionModel].map((model) => model.init()))

  const server = app.listen(config.PORT, config.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1')
  await new Promise<void>((resolve, reject) => {
    server.once('listening', resolve)
    server.once('error', reject)
  })
  console.log('APIWatch listening on port ' + config.PORT)

  const shutdown = () => {
    server.close((error) => {
      if (error) process.exitCode = 1
      void mongoose.disconnect().catch(() => { process.exitCode = 1 })
    })
  }
  process.once('SIGTERM', shutdown)
  process.once('SIGINT', shutdown)
} catch (error) {
  if (error instanceof ZodError) {
    console.error('Invalid APIWatch configuration', error.issues.map((issue) => ({ field: issue.path.join('.'), message: issue.message })))
  } else {
    const failure = error as NodeJS.ErrnoException | null
    console.error('APIWatch startup failed', { type: failure?.name, code: failure?.code })
  }
  await mongoose.disconnect()
  process.exitCode = 1
}
