import { describe, expect, it } from 'vitest'
import { compareSamples, demoSample } from './demo'
import { diffJson } from './diff'

describe('JSON comparison', () => {
  it('reports nested type, value, added and removed differences', () => {
    const report = compareSamples(demoSample('stable'), demoSample('changed'), 1)
    expect(report.changes.map(({ kind, path }) => [kind, path])).toEqual([
      ['TYPE_CHANGED', '$.user.id'],
      ['REMOVED', '$.user.email'],
      ['VALUE_CHANGED', '$.user.role'],
      ['ADDED', '$.user.displayName'],
    ])
    expect(report).toMatchObject({ baselineVersion: 1, latencyDeltaMs: 150, latencyDeltaPercent: 37.5, latencyRegression: true })
  })

  it('handles array positions, null and keys requiring quotes', () => {
    expect(diffJson({ 'x.y': [null, 2] }, { 'x.y': [false] })).toEqual([
      { path: '$["x.y"]', kind: 'ARRAY_LENGTH_CHANGED', baseline: 2, current: 1 },
      { path: '$["x.y"][0]', kind: 'TYPE_CHANGED', baseline: 'null', current: 'boolean' },
    ])
  })

  it('treats object keys as own properties', () => {
    expect(diffJson({ toString: 1 }, {})).toEqual([
      { path: '$.toString', kind: 'REMOVED', baseline: 1 },
    ])
    expect(diffJson({ a: {}, b: [] }, { b: [], a: {} })).toEqual([])
  })

  it('requires both relative and absolute latency thresholds', () => {
    const sample = demoSample('stable')
    expect(compareSamples(sample, { ...sample, durationMs: 500 }, 1).latencyRegression).toBe(false)
    expect(compareSamples({ ...sample, durationMs: 100 }, { ...sample, durationMs: 130 }, 1).latencyRegression).toBe(false)
    expect(compareSamples(sample, sample, 1).changes).toEqual([])
  })
})

