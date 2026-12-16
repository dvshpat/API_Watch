import type { Comparison, Execution, Scenario } from '@apiwatch/shared'
import { diffJson } from './diff'

type Sample = Pick<Execution, 'status' | 'durationMs' | 'body'>

const samples: Record<Scenario, Sample> = {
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
  return samples[scenario]
}

export function compareSamples(baseline: Sample, current: Sample, baselineVersion: number): Comparison {
  const latencyDeltaMs = current.durationMs - baseline.durationMs
  return {
    baselineVersion,
    changes: diffJson(baseline.body, current.body),
    latencyDeltaMs,
    latencyDeltaPercent: baseline.durationMs > 0 ? latencyDeltaMs / baseline.durationMs * 100 : null,
    latencyRegression: current.durationMs > baseline.durationMs * 1.25 && latencyDeltaMs >= 100,
  }
}

