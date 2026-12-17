import { defineConfig } from '@playwright/test'

const origin = 'http://localhost:5173'
const liveOrigin = process.env.APIWATCH_LIVE_ORIGIN
if (liveOrigin) {
  const url = new URL(liveOrigin)
  if (url.protocol !== 'https:' || url.origin !== liveOrigin) {
    throw new Error('APIWATCH_LIVE_ORIGIN must be an HTTPS origin with no trailing slash.')
  }
}

export default defineConfig({
  testDir: './tests/e2e',
  grep: liveOrigin ? /compares a changed response with a saved baseline/ : undefined,
  use: { baseURL: liveOrigin ?? origin, channel: process.env.PLAYWRIGHT_CHANNEL },
  webServer: liveOrigin ? undefined : [
    {
      command: 'npm run dev:api',
      url: 'http://127.0.0.1:4000/api/v1/health',
      env: {
        NODE_ENV: 'test',
        WEB_ORIGIN: origin,
        PORT: '4000',
        ALLOWED_TARGET_ORIGINS: 'https://approved.example,https://second.example',
        DATA_ENCRYPTION_KEY: 'a1'.repeat(32),
        MONGODB_URI: process.env.APIWATCH_TEST_MONGODB_URI ?? 'mongodb://127.0.0.1:27017/apiwatch_test',
      },
    },
    { command: 'npm run dev:web', url: origin, env: { PORT: '4000' } },
  ],
})
