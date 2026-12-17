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


describe('ignored comparison paths', () => {
  it('filters exact paths, quoted keys, and wildcard array fields', () => {
    const before = { items: [{ stamp: 1, value: 1 }, { stamp: 1, value: 2 }], 'x.y': null, gone: true }
    const after = { items: [{ stamp: 2, value: 1 }, { stamp: 2, value: 3 }], 'x.y': true, added: 1 }
    expect(diffJson(before, after, 200, ['$.items[*].stamp', '$["x.y"]', '$.gone', '$.added'])).toEqual([
      { kind: 'VALUE_CHANGED', path: '$.items[1].value', baseline: 2, current: 3 },
    ])
  })

  it('preserves matching positions and excludes ignored descendants from previews', () => {
    expect(diffJson({ items: [1, 2] }, { items: [9, 2, 3], extra: { hidden: true, shown: 1 } }, 200,
      ['$.items[0]', '$.items[2]', '$.extra.hidden'])).toEqual([
      { kind: 'ADDED', path: '$.extra', current: { shown: 1 } },
    ])
  })

  it('records the applied rules and keeps latency evaluation independent', () => {
    const report = compareSamples(demoSample('stable'), demoSample('changed'), 1, ['$.user'])
    expect(report).toMatchObject({ ignoredPaths: ['$.user'], changes: [], latencyRegression: true })
  })
})
