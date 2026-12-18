# APIWatch

APIWatch helps developers spot API regressions before they affect clients. Capture a known-good JSON response, run the endpoint after a change, and review which fields, status codes, assertions, or timings changed.

## What you can do

- Organize endpoints by project and review recent regressions from the dashboard.
- Run the built-in sample or configure an HTTP method, URL, headers, and JSON body for an API you control.
- Add no-code assertions for response status, latency, headers, JSON values, and response text.
- Save and reactivate baseline versions, ignore volatile JSON fields in future comparisons, and open past reports.

## Run locally

Install Node.js 26 or 24, npm, and Docker with Compose. Run these commands from the repository root.

```sh
git clone https://github.com/dvshpat/API_Watch.git
cd API_Watch
npm ci
docker compose up -d
npm run dev:api
```

In a second terminal, run `npm run dev:web` and open [APIWatch](http://localhost:5173). The API uses port 4000 and connects to `mongodb://127.0.0.1:27017/apiwatch` by default. The bundled demo requires no API credentials. To use an existing MongoDB instance or override defaults, copy [`.env.example`](.env.example) to `.env` and update the settings.

## Try the regression workflow

1. Create a local account, then create a project and add a **Synthetic demo** endpoint.
2. Add a **JSON field type** assertion for `$.user.id` and choose **number** as the expected type.
3. Run **Stable profile** and choose **Save as baseline**.
4. Select **Changed profile** and run it. The report shows four JSON changes, a failed assertion, and a simulated 150 ms latency increase.
5. Open **Dashboard → Recent regressions → View report**. Refresh the report to see the saved results.

APIWatch stores completed runs in MongoDB. A baseline version points to an immutable run, and each comparison keeps the baseline version it used. The most recent 30 runs are shown in the endpoint workspace. The fixture supplies simulated timings. Comparison uses positional arrays and reports a latency regression when the new duration exceeds the baseline by both 25% and at least 100 ms.

## Screenshots

The dashboard shows the sample project's counts and links to the saved regression.

![APIWatch dashboard with one project, one endpoint, and a recent regression](docs/demo/apiwatch-dashboard.png)

The saved report shows the baseline comparison, the response, and the failed numeric ID assertion.

![Saved APIWatch report showing four JSON changes, a simulated 150 ms latency increase, and one failed assertion](docs/demo/apiwatch-regression-report.png)

## Stack and architecture

```mermaid
flowchart LR
    UI["React workspace"] --> API["Node.js / Express API"]
    API --> Engine["Regression engine"]
    API --> DB[("MongoDB via Mongoose")]
    Engine --> Source["Demo fixture or approved HTTP endpoint"]
```

- [`apps/web`](apps/web) renders the React and TypeScript workspace, uses TanStack Query for server data, and serves assets through Vite in development.
- [`apps/api`](apps/api) runs on Node.js and Express. Cookie sessions identify the account, workspace routes authorize its resources, and the regression engine compares responses and evaluates assertions.
- [`packages/shared`](packages/shared) provides Zod validation schemas and shared TypeScript types.
- [MongoDB models](apps/api/src/db/models.ts) use Mongoose to persist users, sessions, projects, endpoints, and executions. Endpoints store references to their baseline executions. Vite proxies API requests in development. The production server serves the built UI and the API from one origin.

## Verification

```sh
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Playwright starts the development servers and uses an `apiwatch_test` database on local MongoDB. Stop any development servers on ports 4000 and 5173 before running it. Set `APIWATCH_TEST_MONGODB_URI` to use a dedicated MongoDB instance or `PLAYWRIGHT_CHANNEL=chrome` to use installed Chrome.

[GitHub Actions](https://github.com/dvshpat/API_Watch/actions/workflows/ci.yml) runs TypeScript checks, unit tests, the production build, Playwright against MongoDB, and a smoke test against the built Docker image. The browser suite covers the saved regression workflow, data isolation across two accounts, HTTP endpoint configuration, and baseline reactivation.

## CodeZero development review

CodeZero searched the indexed APIWatch repository and traced the following three tasks during a read-only review. The findings were checked against the implementation and existing Playwright scenarios.

| Task | How CodeZero helped | Independent verification and outcome |
| --- | --- | --- |
| Trace the baseline and saved comparison | Followed baseline promotion, fixture execution, comparison, and persistence across the API and UI. | Checked the [run and promotion handlers](apps/api/src/modules/workspace.ts) and [demo fixtures](apps/api/src/domain/demo.ts). A successful run with passing assertions can become a baseline. The changed run stores its comparison against that version. The verified demo shows four JSON changes, a failed type assertion, and a simulated 150 ms increase that persists after reload. |
| Follow a dashboard item to its report | Identified the five regression signals, the dashboard link keyed by execution ID, and the report ownership check. | Checked the [dashboard routes](apps/api/src/modules/dashboard.ts), [dashboard link](apps/web/src/dashboard.tsx), and [report page](apps/web/src/report-page.tsx). The [Playwright suite](tests/e2e/workflow.spec.ts) verifies the linked report after reload and a 404 when another account requests it. |
| Review dashboard test coverage | Found that the scenarios exercise a single regression per account and leave the ten-result cutoff untested. | Compared the aggregation's descending sort and limit with the [Playwright assertions](tests/e2e/workflow.spec.ts). Confirmed that multi-result ordering and the cutoff still need coverage. A future test can create eleven regressions and verify that the ten newest appear in order. |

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

## Known limitations

- Runs are started manually. Scheduled monitoring and notifications are outside this release.
- Arrays are compared by position. Reordering elements can produce multiple changes. Use ignored paths for known volatile fields.
- Demo latency is simulated. Live HTTP requests require a server-approved origin and accept UTF-8 JSON or an empty response body.
- The dashboard shows ten recent regressions. The endpoint workspace shows the latest 30 executions.

## Deployment

See [Deploy APIWatch on Railway with MongoDB Atlas](docs/deploy-railway.md) for the service, database access, environment variables, and deployment checks.
