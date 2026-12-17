import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'

const password = 'A long demo passphrase!'
const origin = 'http://localhost:5173'

test('compares a changed response with a saved baseline', async ({ page }) => {
  if (process.env.APIWATCH_LIVE_ORIGIN) {
    const ready = await page.request.get('/api/v1/health')
    expect(ready.status()).toBe(200)
    expect(await ready.json()).toEqual({ database: 'connected' })
  }
  const email = randomUUID() + '@example.com'
  await page.goto('/')
  await page.getByRole('link', { name: 'Create an account' }).click()
  await page.getByLabel('Display name').fill('Demo Developer')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Create account' }).click()
  await page.getByRole('button', { name: 'Sign out' }).click()
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Recent regressions' })).toContainText('Add an endpoint')
  await page.getByRole('link', { name: 'Projects', exact: true }).click()

  await page.getByLabel('Project name').fill('Profile API')
  await page.getByRole('button', { name: 'Create project' }).click()
  await page.getByLabel('Endpoint name').fill('User profile')
  await page.getByRole('button', { name: 'Add endpoint' }).click()
  await page.getByLabel('Assertion type').selectOption('FIELD_TYPE')
  await page.getByLabel('Assertion name').fill('User ID remains numeric')
  await page.getByLabel('JSON path', { exact: true }).fill('$.user.id')
  await page.getByLabel('Expected JSON type').selectOption('number')
  await page.getByRole('button', { name: 'Add assertion' }).click()
  await expect(page.getByRole('button', { name: 'Edit User ID remains numeric' })).toBeVisible()
  await page.getByRole('button', { name: 'Run sample' }).click()
  await expect(page.getByRole('region', { name: 'Assertion results' }).getByText('1 passed · 0 failed')).toBeVisible()
  await page.getByRole('button', { name: 'Save as baseline' }).click()
  await expect(page.getByText('Active baseline v1', { exact: true })).toBeVisible()

  await page.getByLabel('Response scenario').selectOption('changed')
  await page.getByRole('button', { name: 'Run sample' }).click()
  const report = page.getByRole('region', { name: 'Regression report' })
  await expect(report.getByText('Compared with baseline v1')).toBeVisible()
  await expect(report.getByText('Type changed', { exact: true })).toBeVisible()
  await expect(report.getByText('$.user.email', { exact: true })).toBeVisible()
  await expect(report.getByText('Latency regression: +150 ms (+37.5%)')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Assertion results' }).getByText('0 passed · 1 failed')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save as baseline' })).toBeDisabled()

  await page.reload()
  await expect(report.getByText('Compared with baseline v1')).toBeVisible()
  await page.getByRole('button', { name: /Stable profile/ }).click()
  await expect(report.getByText('No active baseline when this run was captured.')).toBeVisible()

  await page.getByRole('button', { name: 'Run sample' }).click()
  await expect(report.getByText('No JSON differences.')).toBeVisible()
  await page.getByRole('navigation', { name: 'Workspace' }).getByRole('link', { name: 'Dashboard' }).click()
  const totals = page.locator('dl[aria-label="Workspace totals"]')
  await expect(totals.locator('dd')).toHaveText(['1', '1'])
  const recent = page.getByRole('region', { name: 'Recent regressions' })
  await expect(recent.getByRole('link')).toHaveCount(1)
  const savedReport = recent.getByRole('link', { name: /User profile.*Profile API.*1 failed assertion.*View report/ })
  await expect(savedReport).toContainText('4 JSON changes')
  await savedReport.click()
  await expect(page).toHaveURL(/\/reports\/[a-f0-9]+$/)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'User profile' })).toBeVisible()
  await expect(report.getByText('$.user.email', { exact: true })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Assertion results' })).toContainText('0 passed · 1 failed')
})

test('requires an allowed origin and scopes workspace data to its owner', async ({ playwright }) => {
  const first = await playwright.request.newContext({ baseURL: origin, extraHTTPHeaders: { Origin: origin } })
  const second = await playwright.request.newContext({ baseURL: origin, extraHTTPHeaders: { Origin: origin } })
  try {
    for (const account of [first, second]) {
      const session = await account.post('/api/v1/auth/register', {
        data: { email: randomUUID() + '@example.com', password, displayName: 'Privacy check' },
      })
      expect(session.status()).toBe(201)
    }
    const denied = await first.post('/api/v1/projects', {
      headers: { Origin: 'https://example.com' },
      data: { name: 'Blocked mutation' },
    })
    expect(denied.status()).toBe(403)

    const created = await first.post('/api/v1/projects', { data: { name: 'Private project' } })
    expect(created.status()).toBe(201)
    const project = await created.json()
    const endpoint = await first.post('/api/v1/projects/' + project.id + '/endpoints', { data: { name: 'Private endpoint' } })
    expect(endpoint.status()).toBe(201)
    const { id: endpointId } = await endpoint.json()
    const assertions = await first.put('/api/v1/endpoints/' + endpointId + '/assertions', {
      data: { assertions: [{ type: 'STATUS_EQUALS', label: 'Expected status', expected: 500 }] },
    })
    expect(assertions.status()).toBe(200)
    const run = await first.post('/api/v1/endpoints/' + endpointId + '/run', { data: {} })
    expect(run.status()).toBe(201)
    const execution = await run.json()
    const firstDashboard = await first.get('/api/v1/dashboard')
    expect(await firstDashboard.json()).toMatchObject({ projectCount: 1, endpointCount: 1,
      recentRegressions: [{ executionId: execution.id, failedAssertions: 1, jsonChanges: 0 }],
    })
    const secondDashboard = await second.get('/api/v1/dashboard')
    expect(await secondDashboard.json()).toEqual({ projectCount: 0, endpointCount: 0, recentRegressions: [] })
    expect((await second.get('/api/v1/reports/' + execution.id)).status()).toBe(404)
    expect((await second.get('/api/v1/projects/' + project.id)).status()).toBe(404)
    expect((await second.get('/api/v1/endpoints/' + endpointId + '/executions')).status()).toBe(404)
    expect((await second.post('/api/v1/endpoints/' + endpointId + '/run', { data: { scenario: 'stable' } })).status()).toBe(404)
  } finally {
    await Promise.all([first.dispose(), second.dispose()])
  }
})

test('configures an HTTP endpoint and keeps saved header values masked', async ({ page }) => {
  await page.goto('/register')
  await page.getByLabel('Display name').fill('HTTP builder')
  await page.getByLabel('Email').fill(randomUUID() + '@example.com')
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Create account' }).click()
  await page.getByRole('link', { name: 'Projects', exact: true }).click()
  await page.getByLabel('Project name').fill('HTTP requests')
  await page.getByRole('button', { name: 'Create project' }).click()
  await page.getByLabel('Endpoint name').fill('Update profile')
  await page.getByLabel('Endpoint type').selectOption('http')
  await page.getByLabel('Method').selectOption('PATCH')
  await page.getByLabel('URL', { exact: true }).fill('https://unapproved.example/profile')
  await page.getByLabel('JSON body').fill('{"active":true}')
  await page.getByRole('button', { name: 'Add endpoint' }).click()
  await expect(page.getByRole('alert')).toHaveText('This target origin is not on the server allowlist.')

  await page.getByLabel('URL', { exact: true }).fill('https://approved.example/profile')
  await page.getByRole('button', { name: 'Add header' }).click()
  await page.getByLabel('Header name 1').fill('Authorization')
  await page.getByLabel('Header value 1').fill('Bearer fixture-only')
  await page.getByRole('button', { name: 'Add endpoint' }).click()

  const request = page.getByRole('region', { name: 'Request configuration' })
  await expect(request.getByLabel('Method')).toHaveValue('PATCH')
  await expect(request.getByLabel('Header value 1')).toHaveValue('')
  await request.getByLabel('Timeout (ms)').fill('2000')
  await request.getByRole('button', { name: 'Save request' }).click()
  await expect(request.getByText('Request configuration saved.')).toBeVisible()

  await request.getByLabel('URL', { exact: true }).fill('https://second.example/profile')
  await request.getByRole('button', { name: 'Save request' }).click()
  await expect(request.getByRole('alert')).toHaveText(/Enter a new value for each secret header/)
  await page.reload()
  await expect(request.getByLabel('URL', { exact: true })).toHaveValue('https://approved.example/profile')
  await expect(request.getByLabel('Timeout (ms)')).toHaveValue('2000')
})

test('ignores selected paths on future runs and reactivates an older baseline', async ({ page }) => {
  await page.goto('/register')
  await page.getByLabel('Display name').fill('Comparison tester')
  await page.getByLabel('Email').fill(randomUUID() + '@example.com')
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Create account' }).click()
  await page.getByRole('link', { name: 'Projects', exact: true }).click()
  await page.getByLabel('Project name').fill('Profile history')
  await page.getByRole('button', { name: 'Create project' }).click()
  await page.getByLabel('Endpoint name').fill('Profile comparison')
  await page.getByRole('button', { name: 'Add endpoint' }).click()
  await page.getByRole('button', { name: 'Run sample' }).click()
  await page.getByRole('button', { name: 'Save as baseline' }).click()
  await expect(page.getByText('Active baseline v1', { exact: true })).toBeVisible()

  await page.getByLabel('Response scenario').selectOption('changed')
  await page.getByRole('button', { name: 'Run sample' }).click()
  const report = page.getByRole('region', { name: 'Regression report' })
  const idChange = report.getByRole('listitem').filter({ hasText: '$.user.id' })
  await idChange.getByRole('button', { name: 'Add exact path' }).click()
  await expect(page.getByLabel('Ignored JSON paths')).toHaveValue('$.user.id')
  await page.getByRole('button', { name: 'Save comparison settings' }).click()
  await expect(page.getByText('Comparison settings saved.')).toBeVisible()
  await expect(idChange).toBeVisible()

  await page.getByRole('button', { name: 'Run sample' }).click()
  await expect(report.getByText('Ignored paths for this run')).toBeVisible()
  await expect(idChange).toHaveCount(0)
  await expect(report.getByText('$.user.role', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Save as baseline' }).click()
  await expect(page.getByText('Active baseline v2', { exact: true })).toBeVisible()

  await page.getByRole('button', { name: 'Activate baseline version 1' }).click()
  await expect(page.getByText('Active baseline v1', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'View baseline version 1' }).click()
  await expect(report.getByText('No active baseline when this run was captured.')).toBeVisible()
  await page.getByRole('button', { name: 'Run sample' }).click()
  await expect(report.getByText('Compared with baseline v1')).toBeVisible()
  await expect(idChange).toHaveCount(0)
})
