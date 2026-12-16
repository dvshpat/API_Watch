import { loadEnvFile } from 'node:process'

try {
  loadEnvFile(new URL('../../../.env', import.meta.url))
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
}

const { default: mongoose } = await import('mongoose')
const { config } = await import('./config')
const { UserModel, SessionModel, ProjectModel, EndpointModel, ExecutionModel } = await import('./db/models')
const { createApp } = await import('./app')

try {
  await mongoose.connect(config.MONGODB_URI, { serverSelectionTimeoutMS: 5000 })
  await Promise.all([UserModel, SessionModel, ProjectModel, EndpointModel, ExecutionModel].map((model) => model.init()))
  const app = await createApp()
  app.listen(config.PORT, config.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1', () => {
    console.log('APIWatch API listening on port ' + config.PORT)
  })
} catch (error) {
  console.error('APIWatch startup failed', error instanceof Error ? error.name : 'UnknownError')
  await mongoose.disconnect()
  process.exitCode = 1
}

