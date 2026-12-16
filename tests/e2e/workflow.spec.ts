import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'

const password = 'A long demo passphrase!'
const origin = 'http://localhost:5173'

test('compares a changed response with a saved baseline', async ({ page }) => {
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

  await page.getByLabel('Project name').fill('Profile API')
  await page.getByRole('button', { name: 'Create project' }).click()
  await page.getByLabel('Endpoint name').fill('User profile')
  await page.getByRole('button', { name: 'Add endpoint' }).click()
  await page.getByRole('button', { name: 'Run sample' }).click()
  await page.getByRole('button', { name: 'Save as baseline' }).click()
  await expect(page.getByText('Active baseline v1', { exact: true })).toBeVisible()

  await page.getByLabel('Response scenario').selectOption('changed')
  await page.getByRole('button', { name: 'Run sample' }).click()
  const report = page.getByRole('region', { name: 'Regression report' })
  await expect(report.getByText('Compared with baseline v1')).toBeVisible()
  await expect(report.getByText('Type changed', { exact: true })).toBeVisible()
  await expect(report.getByText('$.user.email', { exact: true })).toBeVisible()
  await expect(report.getByText('Latency regression: +150 ms (+37.5%)')).toBeVisible()

  await page.reload()
  await expect(report.getByText('Compared with baseline v1')).toBeVisible()
  await page.getByRole('button', { name: /Stable profile/ }).click()
  await expect(report.getByText('No active baseline when this run was captured.')).toBeVisible()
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
    expect((await second.get('/api/v1/projects/' + project.id)).status()).toBe(404)
    expect((await second.get('/api/v1/endpoints/' + endpointId + '/executions')).status()).toBe(404)
    expect((await second.post('/api/v1/endpoints/' + endpointId + '/run', { data: { scenario: 'stable' } })).status()).toBe(404)
  } finally {
    await Promise.all([first.dispose(), second.dispose()])
  }
})

