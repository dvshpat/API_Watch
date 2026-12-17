import { z } from 'zod'

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json }

export const maxRequestBytes = 262_144
export const maxResponseBytes = 1_048_576
export const methods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const

export function isBoundedJson(input: unknown): input is Json {
  const stack = [{ value: input, depth: 0 }]
  let nodes = 0
  while (stack.length) {
    const { value, depth } = stack.pop()!
    if (++nodes > 50_000 || depth > 32) return false
    if (value === null || typeof value === 'string' || typeof value === 'boolean') continue
    if (typeof value === 'number' && Number.isFinite(value)) continue
    if (!value || typeof value !== 'object' || (!Array.isArray(value) && Object.getPrototypeOf(value) !== Object.prototype)) return false
    for (const [key, child] of Object.entries(value)) {
      if (key.length > 256 || stack.length >= 50_000) return false
      stack.push({ value: child, depth: depth + 1 })
    }
  }
  return true
}

export const jsonSchema = z.custom<Json>(isBoundedJson, 'Use a JSON value with at most 32 levels of nesting.')

export const headerName = z.string().trim().min(1).max(128).regex(/^[!#$%&'*+.^_\x60|~0-9A-Za-z-]+$/)
  .transform((name) => name.toLowerCase())
export const headerValue = z.string().max(8192).regex(/^[\x20-\x7e]*$/, 'Header values must use printable ASCII.')
const systemHeaders = new Set([
  'host', 'connection', 'content-length', 'transfer-encoding', 'upgrade', 'expect', 'te',
  'trailer', 'keep-alive', 'accept-encoding', 'content-encoding', 'proxy-connection', 'proxy-authorization',
  'proxy-authenticate', 'forwarded', 'via', 'cookie', 'set-cookie',
])

export function isSensitiveHeader(name: string) {
  return /authorization|cookie|api[-_]?key|auth[-_]?key|token|secret|password/i.test(name)
}

const requestHeader = z.object({
  name: headerName,
  value: headerValue.optional(),
  secret: z.boolean().default(false),
}).superRefine((header, ctx) => {
  if (systemHeaders.has(header.name) || header.name.startsWith('x-forwarded-')) {
    ctx.addIssue({ code: 'custom', path: ['name'], message: 'This header is managed by APIWatch.' })
  }
  if (!header.secret && !isSensitiveHeader(header.name) && header.value === undefined) {
    ctx.addIssue({ code: 'custom', path: ['value'], message: 'Enter a header value.' })
  }
})

export const httpRequestSchema = z.object({
  method: z.enum(methods),
  url: z.url({ protocol: /^https?$/ }).max(2048),
  headers: z.array(requestHeader).max(50).default([]),
  body: jsonSchema.optional(),
  timeoutMs: z.number().int().min(100).max(30_000).default(5000),
  followRedirects: z.boolean().default(false),
}).superRefine((request, ctx) => {
  const names = new Set<string>()
  for (const [index, header] of request.headers.entries()) {
    if (names.has(header.name)) ctx.addIssue({ code: 'custom', path: ['headers', index], message: 'Use each header name once.' })
    names.add(header.name)
  }
  if (request.method === 'GET' && request.body !== undefined) {
    ctx.addIssue({ code: 'custom', path: ['body'], message: 'GET requests cannot include a JSON body.' })
  }
})

export type HttpRequestInput = z.output<typeof httpRequestSchema>
export type HttpRequest = Omit<HttpRequestInput, 'headers'> & {
  headers: { name: string; secret: boolean; value?: string }[]
}

export const executionErrorCodes = [
  'INVALID_TARGET', 'DNS_FAILURE', 'CONNECTION_REFUSED', 'TLS_FAILURE', 'TIMEOUT', 'REDIRECT_BLOCKED',
  'RESPONSE_TOO_LARGE', 'INVALID_JSON', 'UNSUPPORTED_ENCODING', 'NETWORK_ERROR',
] as const
export type ExecutionFailure = { code: typeof executionErrorCodes[number]; message: string }
