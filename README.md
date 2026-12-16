# APIWatch

APIWatch helps developers capture an API baseline and find breaking response changes and meaningful latency regressions.

## Local setup

Install Node.js 26 (the workspace also supports Node.js 24), npm, and Docker with Compose. Run these commands from the workspace root.

```sh
npm ci
docker compose up -d
npm run dev:api
```

In a second terminal run `npm run dev:web` and open [APIWatch](http://localhost:5173). The API defaults to port 4000 and MongoDB to `mongodb://127.0.0.1:27017/apiwatch`. Use the root `.env.example` to configure overrides. Keep MongoDB running while using the app.

## Try the regression workflow

1. Create an account and a project, then add a demo endpoint.
2. Run **Stable profile** and choose **Save as baseline**.
3. Select **Changed profile** and run it. The report shows a removed field, an added field, a type change, a value change, and a simulated 150 ms latency increase.
4. Select an older run under **Recent executions** to inspect its response and its original comparison.

APIWatch stores completed runs in MongoDB. A baseline version points to an immutable run, and each comparison keeps the baseline version it used. The most recent 30 runs are shown in the endpoint workspace. The fixture supplies simulated timings. Comparison uses positional arrays and reports a latency regression when the new duration exceeds the baseline by both 25% and at least 100 ms.

## Code layout

- `apps/web` contains the React, Vite, and TanStack Query workspace. Vite proxies API requests during development.
- `apps/api` contains the Express API, Mongoose persistence, cookie sessions, and regression engine.
- `packages/shared` contains Zod request schemas and shared data types.

## Verification

```sh
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Playwright starts the development servers and uses an `apiwatch_test` database on local MongoDB. Stop any development servers on ports 4000 and 5173 before running it. Set `APIWATCH_TEST_MONGODB_URI` to use a dedicated MongoDB instance or `PLAYWRIGHT_CHANNEL=chrome` to use installed Chrome.

## Current scope

The first slice supports the built-in synthetic profile. Configurable HTTP requests, outbound target policy, secret headers, no-code assertions, ignored JSON paths, and deployment are subsequent milestones.

