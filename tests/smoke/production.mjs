import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'

const [baseUrl, origin] = process.argv.slice(2)
assert.ok(baseUrl && origin, 'Pass the local service URL and the configured production WEB_ORIGIN.')
const base = new URL(baseUrl)
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname), 'Use the isolated local smoke-test service.')

function get(path, options) {
  return fetch(new URL(path, base), { signal: AbortSignal.timeout(5000), ...options })
}

let health
for (let attempt = 0; attempt < 35; attempt++) {
  health = await get('/api/v1/health').catch(() => undefined)
  if (health?.ok) break
  await delay(1000)
}
assert.equal(health?.status, 200, 'APIWatch did not become ready.')
assert.deepEqual(await health.json(), { database: 'connected' })

const page = await get('/dashboard', { headers: { Accept: 'text/html' } })
assert.equal(page.status, 200)
assert.match(page.headers.get('cache-control') ?? '', /no-cache/)
const html = await page.text()
const script = /<script\b[^>]*\bsrc="(\/assets\/[^"]+)"/.exec(html)?.[1]
assert.ok(script, 'Expected a built Vite script in the SPA.')
const asset = await get(script)
assert.equal(asset.status, 200)
assert.match(asset.headers.get('content-type') ?? '', /javascript/)
assert.match(asset.headers.get('cache-control') ?? '', /immutable/)
await asset.arrayBuffer()
assert.equal((await get('/assets/missing.js')).status, 404)

const rejected = await get('/api/v1/auth/register', { method: 'POST', headers: { Origin: 'https://other.example' } })
assert.equal(rejected.status, 403)
const register = await get('/api/v1/auth/register', {
  method: 'POST',
  headers: { Origin: origin, 'Content-Type': 'application/json' },
  body: JSON.stringify({
    email: randomUUID() + '@example.com',
    displayName: 'Production smoke check',
    password: randomUUID(),
  }),
})
assert.equal(register.status, 201)
const setCookie = register.headers.get('set-cookie') ?? ''
assert.ok(setCookie.startsWith('__Host-apiwatch-session='), 'Expected the production session cookie.')
for (const flag of ['Secure', 'HttpOnly', 'SameSite=Lax', 'Path=/']) {
  assert.ok(setCookie.split('; ').includes(flag), 'Missing session cookie flag ' + flag)
}
const Cookie = setCookie.split(';', 1)[0]
const dashboard = await get('/api/v1/dashboard', { headers: { Cookie } })
assert.equal(dashboard.status, 200)
assert.deepEqual(await dashboard.json(), { projectCount: 0, endpointCount: 0, recentRegressions: [] })

const missing = await get('/api/v1/missing', { headers: { Cookie, Accept: 'text/html' } })
assert.equal(missing.status, 404)
assert.match(missing.headers.get('content-type') ?? '', /application\/json/)
const deepLink = await get('/reports/000000000000000000000000', { headers: { Accept: 'text/html' } })
assert.equal(deepLink.status, 200)
assert.match(await deepLink.text(), /<div id="root">/)

console.log('Production smoke check passed.')
