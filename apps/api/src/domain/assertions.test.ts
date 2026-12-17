import { expect, it } from 'vitest'
import { assertionsSchema } from '@apiwatch/shared'
import { evaluateAssertions } from './assertions'
import { demoSample } from './demo'

it('evaluates response checks and handles missing paths, null and array indices', () => {
  const sample = {
    ...demoSample('stable'),
    body: { user: { id: 17, email: null }, items: [{ id: 1 }] },
  }
  const rules = assertionsSchema.parse([
    { label: 'status', type: 'STATUS_EQUALS', expected: 200 },
    { label: 'status range', type: 'STATUS_IN_RANGE', min: 200, max: 299 },
    { label: 'latency boundary', type: 'LATENCY_BELOW', expectedMs: 400 },
    { label: 'content type', type: 'HEADER_EQUALS', name: 'Content-Type', expected: 'application/json' },
    { label: 'type', type: 'FIELD_TYPE', path: '$.user.id', expected: 'number' },
    { label: 'null exists', type: 'FIELD_EXISTS', path: '$.user.email' },
    { label: 'item', type: 'VALUE_EQUALS', path: '$.items[0]', expected: { id: 1 } },
    { label: 'array length', type: 'ARRAY_LENGTH', path: '$.items', operator: 'gte', expected: 2 },
    { label: 'inherited field', type: 'FIELD_EXISTS', path: '$.user.constructor' },
    { label: 'text', type: 'TEXT_CONTAINS', expected: '"id":17' },
  ])
  expect(evaluateAssertions(rules, sample).map((result) => result.passed))
    .toEqual([true, true, false, true, true, true, true, false, false, true])
})

it('rejects invalid configurations at save time', () => {
  expect(assertionsSchema.safeParse([{ label: 'range', type: 'STATUS_IN_RANGE', min: 400, max: 200 }]).success).toBe(false)
  expect(assertionsSchema.safeParse([{ label: 'path', type: 'FIELD_EXISTS', path: '$..id' }]).success).toBe(false)
  expect(assertionsSchema.safeParse([{ label: 'secret', type: 'HEADER_EQUALS', name: 'Authorization', expected: 'secret' }]).success).toBe(false)
})
