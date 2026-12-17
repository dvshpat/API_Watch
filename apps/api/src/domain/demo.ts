import type { Comparison, Scenario } from '@apiwatch/shared'
import type { Sample } from '../infrastructure/http/execute'
import { diffJson } from './diff'

type Comparable = Pick<Sample, 'status' | 'durationMs' | 'body'>

const samples: Record<Scenario, Comparable> = {
  stable: {
    status: 200,
    durationMs: 400,
    body: { user: { id: 17, email: 'dev@example.com', role: 'member' }, active: true },
  },
  changed: {
    status: 200,
    durationMs: 550,
    body: { user: { id: '17', role: 'admin', displayName: 'Demo User' }, active: true },
  },
}

export function demoSample(scenario: Scenario): Sample {
  const sample = samples[scenario]
  return { ...sample, headers: { 'content-type': 'application/json' }, responseBytes: Buffer.byteLength(JSON.stringify(sample.body)) }
}

export function compareSamples(baseline: Comparable, current: Comparable, baselineVersion: number, ignoredPaths: string[] = []): Comparison {
  const changes = diffJson(baseline.body, current.body, 201, ignoredPaths)
  const latencyDeltaMs = current.durationMs - baseline.durationMs
  return {
    baselineVersion,
    ignoredPaths,
    changes: changes.slice(0, 200),
    changesTruncated: changes.length > 200,
    statusChange: baseline.status === current.status ? undefined : { baseline: baseline.status, current: current.status },
    latencyDeltaMs,
    latencyDeltaPercent: baseline.durationMs > 0 ? latencyDeltaMs / baseline.durationMs * 100 : null,
    latencyRegression: current.durationMs > baseline.durationMs * 1.25 && latencyDeltaMs >= 100,
  }
}
