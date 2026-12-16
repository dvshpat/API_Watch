import { defineConfig } from '@playwright/test'

const origin = 'http://localhost:5173'

export default defineConfig({
  testDir: './tests/e2e',
  use: { baseURL: origin, channel: process.env.PLAYWRIGHT_CHANNEL },
  webServer: [
    {
      command: 'npm run dev:api',
      url: 'http://127.0.0.1:4000/api/v1/health',
      env: {
        NODE_ENV: 'test',
        WEB_ORIGIN: origin,
        PORT: '4000',
        MONGODB_URI: process.env.APIWATCH_TEST_MONGODB_URI ?? 'mongodb://127.0.0.1:27017/apiwatch_test',
      },
    },
    { command: 'npm run dev:web', url: origin, env: { PORT: '4000' } },
  ],
})

