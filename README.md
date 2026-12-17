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

## Configure an HTTP endpoint

1. In the root `.env`, set `ALLOWED_TARGET_ORIGINS` to a comma-separated list of authorized API origins, such as `https://api.example.com`. Include the scheme and any non-default port, then restart the API. The default list is empty.
2. If you need Bearer or API-key headers, generate a persistent key with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` and put it in `DATA_ENCRYPTION_KEY`. Secret headers require HTTPS and are masked after saving. Leave a saved value blank to preserve it on the same origin.
3. In a project, select **HTTP request**, enter a method and URL, and add any headers and JSON body. Save the endpoint, then choose **Run request**. Request edits take effect after **Save request**.

The executor requires an exact approved origin, validates all IPv4 and IPv6 DNS answers, and pins each connection to a validated address. Optional redirects stay on the same origin with up to three hops. Runs accept up to 256 KiB of request JSON, 1 MiB of response data, and one timeout across DNS, redirects, and the response stream. Responses must contain UTF-8 JSON or an empty body. Keep credentials in secret headers so APIWatch can encrypt them.

## Add assertions

From either endpoint type, add a check in **Assertions** and run the endpoint. Checks cover status, latency, headers, JSON field presence and type, JSON value equality, array length, and response text. JSON paths support object properties and array indices, such as `$.user.id` and `$.items[0]`. Results are saved with each run. A new baseline requires a successful response and passing assertions.

## Review recent regressions

After signing in, **Dashboard** shows project and endpoint totals and the ten most recent runs with JSON changes, status changes, latency regressions, failed assertions, or failed requests. Select **View report** to open the saved result for that execution.

## Tune comparisons and manage baselines

Save ignored paths under **Comparison settings**, one per line. Paths can target a property, a quoted key such as `$["request.id"]`, a specific array position, or all positions with a wildcard such as `$.items[*].updatedAt`. A diff row can add an exact path or an array wildcard to the draft. Remove a line and save to compare that path again.

Ignored paths apply to the JSON diff for future runs. Assertions still inspect the response, and previous reports retain their original baseline and comparison rules.

**Baseline versions** lists saved snapshots. Open the original run or activate an older version for future comparisons. Saving a new snapshot adds a version without changing any older snapshot.

## Deployment

See [Deploy APIWatch on Railway with MongoDB Atlas](docs/deploy-railway.md) for the service, database access, environment variables, and deployment checks.
