import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { executeHttp, redactBody } from './execute'
import { createTargetPolicy, isPublicAddress, parseAllowedOrigins } from './target'

describe('target policy', () => {
  const origins = parseAllowedOrigins('https://approved.example')
  it('requires an exact origin before DNS resolution', async () => {
    const resolve = vi.fn(async () => ['8.8.8.8'])
    const authorize = createTargetPolicy(origins, resolve)
    for (const url of [
      'https://other.example/profile', 'https://approved.example:444/profile',
      'http://approved.example/profile', 'https://user:password@approved.example/profile',
    ]) {
      await expect(authorize(new URL(url), new AbortController().signal)).rejects.toMatchObject({ code: 'INVALID_TARGET' })
    }
    expect(resolve).not.toHaveBeenCalled()
  })

  it('rejects restricted IPv4 and IPv6 addresses, including a mixed DNS answer', async () => {
    expect(['127.0.0.1', '10.0.0.1', '169.254.1.1', '100.64.1.1', '::1', '::ffff:127.0.0.1', 'fc01::1', '3fff::1']
      .every((address) => !isPublicAddress(address))).toBe(true)
    expect(isPublicAddress('2606:4700::1111')).toBe(true)
    const url = new URL('https://approved.example/profile')
    const signal = new AbortController().signal
    await expect(createTargetPolicy(origins, async () => ['8.8.8.8', '::1'])(url, signal))
      .rejects.toMatchObject({ code: 'INVALID_TARGET' })
    await expect(createTargetPolicy(origins, async () => ['8.8.8.8', '2606:4700::1111'])(url, signal))
      .resolves.toBe('8.8.8.8')
  })
})

describe('HTTP transport with a controlled fixture', () => {
  const server = createServer(async (request, response) => {
    switch (request.url) {
      case '/same': response.writeHead(303, { location: '/echo' }).end(); return
      case '/other': response.writeHead(307, { location: 'http://other.example/echo' }).end(); return
      case '/big': {
        response.write('[')
        for (let index = 0; index < 17; index++) response.write(' '.repeat(65536))
        response.end(']')
        return
      }
      case '/slow': response.write('['); return
      case '/invalid': response.end('not JSON'); return
    }
    const chunks = []
    for await (const chunk of request) chunks.push(chunk)
    response.setHeader('content-type', 'application/json')
    response.end(JSON.stringify({
      method: request.method, host: request.headers.host, body: Buffer.concat(chunks).toString(),
      tag: request.headers['x-fixture'],
    }))
  })

  let origin: string
  beforeAll(async () => {
    await new Promise<void>((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve))
    origin = 'http://fixture.invalid:' + (server.address() as AddressInfo).port
  })
  afterAll(async () => {
    server.closeAllConnections()
    await new Promise<void>((resolve) => server.close(() => resolve()))
  })

  const testTarget = async () => '127.0.0.1'
  const settings = { method: 'POST', timeoutMs: 2000, followRedirects: true } as const

  it('pins the connection while preserving the configured hostname and request body', async () => {
    const result = await executeHttp({ ...settings, url: origin + '/echo', body: { id: 3 } }, { 'x-fixture': 'test' }, testTarget)
    expect(result).toMatchObject({
      status: 200,
      body: { method: 'POST', host: new URL(origin).host, body: '{"id":3}', tag: 'test' },
    })
  })

  it('reauthorizes same-origin redirects and blocks other origins before another connection', async () => {
    const authorize = vi.fn(testTarget)
    const result = await executeHttp({ ...settings, url: origin + '/same', body: { id: 3 } }, {}, authorize)
    expect(result.body).toMatchObject({ method: 'GET', body: '' })
    expect(authorize).toHaveBeenCalledTimes(2)
    authorize.mockClear()
    await expect(executeHttp({ ...settings, url: origin + '/other' }, {}, authorize)).rejects.toMatchObject({ code: 'REDIRECT_BLOCKED' })
    expect(authorize).toHaveBeenCalledTimes(1)
  })

  it.each([['big', 'RESPONSE_TOO_LARGE'], ['slow', 'TIMEOUT'], ['invalid', 'INVALID_JSON']])(
    'limits %s responses', async (path, code) => {
      await expect(executeHttp({ ...settings, timeoutMs: 500, url: origin + '/' + path }, {}, testTarget))
        .rejects.toMatchObject({ code })
    },
  )

  it('redacts a reflected header secret before storing the body', () => {
    expect(redactBody({ value: 'Bearer token123', other: 'prefix token123', token123: 'omit' }, ['Bearer token123', 'token123']))
      .toEqual({ value: '••••', other: 'prefix •' })
  })
})
