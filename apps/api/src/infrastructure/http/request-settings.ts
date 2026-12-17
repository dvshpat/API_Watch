import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { isSensitiveHeader, maxRequestBytes, type HttpRequest, type HttpRequestInput } from '@apiwatch/shared'
import { config } from '../../config'
import { HttpError } from '../../middleware/http'
import { createTargetPolicy, ExecutionError, parseAllowedOrigins, validateTarget } from './target'

type StoredHeader =
  | { name: string; secret: false; value: string }
  | { name: string; secret: true; encrypted: string }

export type StoredRequest = Omit<HttpRequestInput, 'headers'> & { headers: StoredHeader[] }

const origins = parseAllowedOrigins(config.ALLOWED_TARGET_ORIGINS)
export const outboundPolicy = createTargetPolicy(origins)

function encryptionKey() {
  if (!config.DATA_ENCRYPTION_KEY) {
    throw new HttpError(503, 'An administrator must configure header encryption before saving or using secrets.')
  }
  return Buffer.from(config.DATA_ENCRYPTION_KEY, 'hex')
}

function encrypt(name: string, value: string) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv)
  cipher.setAAD(Buffer.from(name))
  const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString('base64')
}

function decrypt(header: Extract<StoredHeader, { secret: true }>) {
  const key = encryptionKey()
  try {
    const bytes = Buffer.from(header.encrypted, 'base64')
    const cipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12))
    cipher.setAAD(Buffer.from(header.name))
    cipher.setAuthTag(bytes.subarray(12, 28))
    return Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString('utf8')
  } catch {
    throw new HttpError(409, 'A saved secret could not be decrypted. Replace the header value and save again.')
  }
}

export function prepareRequest(input: HttpRequestInput, previous?: StoredRequest): StoredRequest {
  let url: URL
  try {
    url = validateTarget(input.url, origins)
  } catch (error) {
    if (error instanceof ExecutionError) throw new HttpError(400, error.message)
    throw error
  }

  if (input.body !== undefined && Buffer.byteLength(JSON.stringify(input.body)) > maxRequestBytes) {
    throw new HttpError(400, 'The JSON request body is too large.')
  }

  const headers = input.headers.map((header): StoredHeader => {
    const secret = header.secret || isSensitiveHeader(header.name)
    if (!secret) return { name: header.name, secret: false, value: header.value! }
    if (url.protocol !== 'https:') throw new HttpError(400, 'Secret headers require HTTPS.')
    if (header.value) return { name: header.name, secret: true, encrypted: encrypt(header.name, header.value) }

    const existing = previous?.headers.find((item) => item.name === header.name)
    if (existing?.secret && new URL(previous!.url).origin === url.origin) return existing
    throw new HttpError(400, 'Enter a new value for each secret header when changing the target origin or header name.')
  })

  const bytes = headers.reduce((total, header) => total + header.name.length + (
    header.secret ? Math.ceil(header.encrypted.length * 3 / 4) : header.value.length
  ) + 4, 0)
  if (bytes > 16_384) throw new HttpError(400, 'Request headers exceed 16 KiB in total.')
  return { ...input, url: url.href, headers }
}

export function requestView(stored: StoredRequest): HttpRequest {
  return {
    ...stored,
    headers: stored.headers.map((header) => header.secret ? { name: header.name, secret: true } : header),
  }
}

export function prepareHeaders(request: StoredRequest) {
  const headers: Record<string, string> = Object.create(null)
  const secrets: string[] = []
  for (const header of request.headers) {
    const value = header.secret ? decrypt(header) : header.value
    headers[header.name] = value
    if (header.secret && value) {
      secrets.push(value)
      const token = /^(?:Bearer|Basic)\s+(.+)$/i.exec(value)?.[1]
      if (header.name === 'authorization' && token) secrets.push(token)
    }
  }
  if (request.body !== undefined) headers['content-type'] ??= 'application/json'
  headers['accept-encoding'] = 'identity'
  headers.accept ??= 'application/json'
  return { headers, secrets }
}
