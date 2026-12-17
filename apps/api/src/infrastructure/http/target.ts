import { Resolver } from 'node:dns/promises'
import { BlockList, isIP } from 'node:net'

import type { ExecutionFailure } from '@apiwatch/shared'

export class ExecutionError extends Error {
  constructor(readonly code: ExecutionFailure['code'], message: string) {
    super(message)
  }
}

const blocked = new BlockList()
const specialIPv4: [string, number][] = [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.31.196.0', 24], ['192.52.193.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16],
  ['192.175.48.0', 24], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24],
  ['224.0.0.0', 3],
]
for (const [address, prefix] of specialIPv4) blocked.addSubnet(address, prefix, 'ipv4')
const specialIPv6: [string, number][] = [
  ['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['2620:4f:8000::', 48], ['3fff::', 20],
]
for (const [address, prefix] of specialIPv6) blocked.addSubnet(address, prefix, 'ipv6')

const globalIPv6 = new BlockList()
globalIPv6.addSubnet('2000::', 3, 'ipv6')

export function isPublicAddress(address: string) {
  const family = isIP(address)
  if (family === 4) return !blocked.check(address, 'ipv4')
  return family === 6 && globalIPv6.check(address, 'ipv6') && !blocked.check(address, 'ipv6')
}

function targetUrl(rawUrl: string) {
  const url = URL.parse(rawUrl)
  if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password
    || url.hash || url.hostname.length > 253
    || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(url.hostname)
    || isIP(url.hostname) || url.hostname.endsWith('.localhost')) {
    throw new ExecutionError('INVALID_TARGET', 'Use an approved HTTP(S) hostname without credentials or a fragment.')
  }
  return url
}

export function parseAllowedOrigins(raw: string) {
  const origins = new Set<string>()
  for (const value of raw.split(',').map((entry) => entry.trim()).filter(Boolean)) {
    const url = targetUrl(value)
    if (url.pathname !== '/' || url.search) throw new Error('Allowed targets must be origins without paths or query strings.')
    origins.add(url.origin)
  }
  return origins
}

export type ResolveAddresses = (hostname: string, signal: AbortSignal) => Promise<string[]>
export type TargetPolicy = (url: URL, signal: AbortSignal) => Promise<string>

async function resolveAddresses(hostname: string, signal: AbortSignal) {
  signal.throwIfAborted()
  const resolver = new Resolver()
  const cancel = () => resolver.cancel()
  signal.addEventListener('abort', cancel, { once: true })
  function emptyOnNotFound(error: NodeJS.ErrnoException) {
    if (error.code === 'ENODATA' || error.code === 'ENOTFOUND') return []
    throw error
  }
  try {
    const [v4, v6] = await Promise.all([
      resolver.resolve4(hostname).catch(emptyOnNotFound),
      resolver.resolve6(hostname).catch(emptyOnNotFound),
    ])
    return [...v4, ...v6]
  } finally {
    cancel()
    signal.removeEventListener('abort', cancel)
  }
}

export function validateTarget(rawUrl: string, origins: ReadonlySet<string>) {
  const url = targetUrl(rawUrl)
  if (!origins.has(url.origin)) {
    throw new ExecutionError('INVALID_TARGET', 'This target origin is not on the server allowlist.')
  }
  return url
}

export function createTargetPolicy(origins: ReadonlySet<string>, resolve: ResolveAddresses = resolveAddresses): TargetPolicy {
  return async (url, signal) => {
    const target = validateTarget(url.href, origins)
    let addresses: string[]
    try {
      addresses = await resolve(target.hostname, signal)
    } catch {
      throw new ExecutionError('DNS_FAILURE', 'The target hostname could not be resolved.')
    }
    if (!addresses.length) throw new ExecutionError('DNS_FAILURE', 'The target hostname could not be resolved.')
    if (addresses.some((address) => !isPublicAddress(address))) {
      throw new ExecutionError('INVALID_TARGET', 'The target resolves to a restricted address.')
    }
    return addresses[0]
  }
}
