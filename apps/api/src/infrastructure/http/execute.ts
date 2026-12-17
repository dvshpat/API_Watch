import { request as httpRequest, type IncomingMessage } from 'node:http'
import { request as httpsRequest, type RequestOptions } from 'node:https'
import { isIP } from 'node:net'
import { performance } from 'node:perf_hooks'
import { isBoundedJson, maxResponseBytes, type HttpRequestInput, type Json } from '@apiwatch/shared'
import { ExecutionError, type TargetPolicy } from './target'

export type Sample = {
  status: number
  durationMs: number
  body: Json
  headers: IncomingMessage['headers']
  responseBytes: number
  text?: string
}

const redirects = new Set([301, 302, 303, 307, 308])

function connect(url: URL, address: string, method: HttpRequestInput['method'], headers: Record<string, string>,
  body: string | undefined, signal: AbortSignal) {
  return new Promise<IncomingMessage>((resolve, reject) => {
    const request = url.protocol === 'https:' ? httpsRequest : httpRequest
    const family = isIP(address)
    const options: RequestOptions = {
      method,
      headers,
      signal,
      agent: false,
      maxHeaderSize: 16_384,
      family,
      rejectUnauthorized: true,
      lookup: (_hostname, _options, callback) => callback(null, address, family),
    }
    const upstream = request(url, options, resolve)
    upstream.on('upgrade', (_response, socket) => {
      socket.destroy()
      reject(new ExecutionError('NETWORK_ERROR', 'Protocol upgrades are unavailable for JSON requests.'))
    })
    upstream.on('error', reject)
    upstream.end(body)
  })
}

async function readResponse(response: IncomingMessage) {
  const encoding = response.headers['content-encoding']
  if (encoding && encoding.toLowerCase() !== 'identity') {
    throw new ExecutionError('UNSUPPORTED_ENCODING', 'The target returned an unsupported content encoding.')
  }
  if (Number(response.headers['content-length']) > maxResponseBytes) {
    throw new ExecutionError('RESPONSE_TOO_LARGE', 'Response body exceeded 1 MiB.')
  }

  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of response) {
    size += chunk.length
    if (size > maxResponseBytes) throw new ExecutionError('RESPONSE_TOO_LARGE', 'Response body exceeded 1 MiB.')
    chunks.push(chunk)
  }
  if (size === 0) return { body: null, text: '', size }

  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks, size))
    const body: unknown = JSON.parse(text)
    if (!isBoundedJson(body)) throw new Error('Unsupported JSON structure')
    return { body, text, size }
  } catch {
    throw new ExecutionError('INVALID_JSON', 'The response was not valid JSON within the supported structure limits.')
  }
}

function safeError(error: unknown, signal: AbortSignal) {
  if (signal.aborted) return new ExecutionError('TIMEOUT', 'The request exceeded its time limit.')
  if (error instanceof ExecutionError) return error
  const code = (error as NodeJS.ErrnoException | undefined)?.code
  if (code === 'ECONNREFUSED') return new ExecutionError('CONNECTION_REFUSED', 'The target refused the connection.')
  if (code && /TLS|CERT|SELF_SIGNED|UNABLE_TO_VERIFY/.test(code)) {
    return new ExecutionError('TLS_FAILURE', 'The target failed TLS verification.')
  }
  return new ExecutionError('NETWORK_ERROR', 'The request could not be completed.')
}

export async function executeHttp(input: Omit<HttpRequestInput, 'headers'>, inputHeaders: Record<string, string>, authorize: TargetPolicy): Promise<Sample> {
  const start = performance.now()
  const signal = AbortSignal.timeout(input.timeoutMs)
  let url = new URL(input.url)
  let method = input.method
  let body = input.body === undefined ? undefined : JSON.stringify(input.body)
  const headers = { ...inputHeaders }
  if (body !== undefined) headers['content-length'] = String(Buffer.byteLength(body))

  try {
    for (let hop = 0; ; hop++) {
      const address = await authorize(url, signal)
      signal.throwIfAborted()
      const response = await connect(url, address, method, headers, body, signal)
      try {
        const status = response.statusCode!
        if (redirects.has(status) && response.headers.location) {
          const next = URL.parse(response.headers.location, url)
          if (!input.followRedirects || hop >= 3 || !next || next.origin !== url.origin) {
            throw new ExecutionError('REDIRECT_BLOCKED', 'The redirect was disabled, crossed origins, or exceeded three hops.')
          }
          if (status === 303 || ((status === 301 || status === 302) && method === 'POST')) {
            method = 'GET'
            body = undefined
            delete headers['content-length']
            delete headers['content-type']
          }
          url = next
          continue
        }
        const result = await readResponse(response)
        return {
          status,
          durationMs: Math.round(performance.now() - start),
          body: result.body,
          text: result.text,
          responseBytes: result.size,
          headers: response.headers,
        }
      } finally {
        response.destroy()
      }
    }
  } catch (error) {
    throw safeError(error, signal)
  }
}

export function redactBody(body: Json, secrets: string[]): Json {
  if (!secrets.length) return body
  const values = [...new Set(secrets)].sort((a, b) => b.length - a.length)
  const mask = (value: string) => {
    if (values.includes(value)) return '••••'
    // A single-character secret can occur frequently, so keep replacement length bounded.
    for (const secret of values) value = value.replaceAll(secret, '•')
    return value
  }
  function visit(value: Json): Json {
    if (typeof value === 'string') return mask(value)
    if (Array.isArray(value)) return value.map(visit)
    if (value !== null && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).filter(([key]) => !values.some((secret) => key.includes(secret)))
        .map(([key, child]) => [key, visit(child)]))
    }
    return values.includes(String(value)) ? '••••' : value
  }
  return visit(body)
}
