# Deploy APIWatch on Railway with MongoDB Atlas

Deploy one Railway service from the repository root. The Docker image builds the React frontend and the Express API, then serves both on the same HTTPS domain. Atlas stores projects, sessions, and run history. The service needs no Railway volume.

## 1. Prepare Atlas

1. Create an Atlas project and cluster. A Free cluster is suitable for a small demo. Choose a region close to the Railway service.
2. In **Database & Network Access**, create a dedicated password-authenticated database user with the `readWrite` role scoped to the `apiwatch` database. The API creates its collections and indexes on startup. Copy the driver connection string, percent-encode any reserved characters in the username and password, and set the database path to `/apiwatch`. Keep the remaining Atlas-provided query parameters.
3. In the Atlas project's **IP Access List**, add the Railway service's outbound IPs. For a stable allowlist, enable **Static Outbound IPs** in Railway and add every address it assigns for the deployment region as a `/32`. Redeploy after enabling static IPs. Railway provides this feature on Pro. Update the Atlas access list before moving the service to another region.

Reference [Atlas database users](https://www.mongodb.com/docs/atlas/security-add-mongodb-users/), [Atlas driver connections](https://www.mongodb.com/docs/atlas/driver-connection/), [Atlas IP access lists](https://www.mongodb.com/docs/atlas/security/ip-access-list/), and [Railway static outbound IPs](https://docs.railway.com/networking/static-outbound-ips).

## 2. Configure Railway

1. Create a service from the project's GitHub repository and leave the root directory at the repository root. Railway detects the root `Dockerfile`. Leave custom build and start commands empty so the Dockerfile controls both.
2. Under **Networking → Public Networking**, generate a Railway domain or attach a custom domain. Use this hostname as the public entry point for both the UI and the API.
3. In the service's **Variables** tab, add the values below. Railway injects `PORT`, and the API listens on it.
4. In the service's deploy settings, set **Healthcheck Path** to `/api/v1/health`. Keep one replica for the demo because rate-limit counters are in memory. Apply the changes and deploy.

Reference [Railway Dockerfiles](https://docs.railway.com/builds/dockerfiles), [public domains](https://docs.railway.com/networking/domains/working-with-domains), [variables](https://docs.railway.com/variables), and [healthchecks](https://docs.railway.com/deployments/healthchecks).

| Variable | Value |
| --- | --- |
| `MONGODB_URI` | Required. Set the full Atlas driver URI as a secret. Example shape `mongodb+srv://USER:PASSWORD@CLUSTER.mongodb.net/apiwatch?retryWrites=true&w=majority`. |
| `WEB_ORIGIN` | Set to the public HTTPS origin, such as `https://apiwatch.example.com`, with no trailing slash. When omitted, the app uses `https://` plus Railway's `RAILWAY_PUBLIC_DOMAIN`. |
| `RAILWAY_DEPLOYMENT_DRAINING_SECONDS` | Set to `40` to give in-flight requests time to finish during a redeploy. |
| `DATA_ENCRYPTION_KEY` | Required when using secret request headers. Generate 32 random bytes as 64 hex characters and keep the same value across deploys. |
| `ALLOWED_TARGET_ORIGINS` | Optional. Comma-separated exact origins for APIs you are authorized to test. Leave empty for the built-in synthetic demo. |
| `SESSION_TTL_HOURS` | Optional. Defaults to `168`. |

The image sets `NODE_ENV=production`. Keep production secrets in Railway variables. Generate an encryption key locally with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Replacing the key requires re-entering any existing saved secret header values. See the [Railway variable reference](https://docs.railway.com/variables/reference).

## 3. Verify the deployment

- Open `https://<public-domain>/api/v1/health` and check for HTTP 200 and `{"database":"connected"}`.
- Open the root URL, create an account, and run a synthetic endpoint. Save **Stable profile** as the baseline, run **Changed profile**, and open its report from the dashboard.
- Refresh the report URL directly. Confirm that the report reloads and that the account stays signed in over HTTPS.
- If startup fails, check Railway's deployment logs, Atlas's IP Access List, and the database user's credentials and privileges. If sign-in or other write requests return 403, match `WEB_ORIGIN` to the exact HTTPS origin shown in the browser. See [Atlas connection troubleshooting](https://www.mongodb.com/docs/atlas/troubleshoot-connection/).

For a browser smoke test, run `APIWATCH_LIVE_ORIGIN=https://<public-domain> npm run test:e2e` in Bash. In PowerShell, set `$env:APIWATCH_LIVE_ORIGIN = "https://<public-domain>"` before running `npm run test:e2e`. Use the deployment’s HTTPS origin without a trailing slash. Live mode starts no local servers and runs only the synthetic workflow. It leaves one test account and project in the deployed database.
