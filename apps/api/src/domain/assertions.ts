import { isDeepStrictEqual } from 'node:util'
import { assertionSchema, type Assertion, type AssertionResult, type Json } from '@apiwatch/shared'
import type { Sample } from '../infrastructure/http/execute'

function readPath(root: Json, path: string): Json | undefined {
  let current: Json = root
  for (const match of path.matchAll(/\.([A-Za-z_$][\w$-]*)|\[(\d+)\]/g)) {
    const [, key, index] = match
    if (index !== undefined) {
      if (!Array.isArray(current) || !Object.hasOwn(current, index)) return undefined
      current = current[Number(index)]
    } else {
      if (!current || typeof current !== 'object' || Array.isArray(current) || !Object.hasOwn(current, key)) return undefined
      current = current[key]
    }
  }
  return current
}

function check(rule: Assertion, sample: Sample) {
  switch (rule.type) {
    case 'STATUS_EQUALS': return [sample.status === rule.expected, 'Expected status ' + rule.expected + '. Received ' + sample.status] as const
    case 'STATUS_IN_RANGE': return [sample.status >= rule.min && sample.status <= rule.max, 'Expected status ' + rule.min + '–' + rule.max + '. Received ' + sample.status] as const
    case 'LATENCY_BELOW': return [sample.durationMs < rule.expectedMs, 'Expected under ' + rule.expectedMs + ' ms. Measured ' + sample.durationMs + ' ms'] as const
    case 'HEADER_EXISTS': return [Object.hasOwn(sample.headers, rule.name), 'Header ' + rule.name + ' exists'] as const
    case 'HEADER_EQUALS': {
      const value = Object.hasOwn(sample.headers, rule.name) ? sample.headers[rule.name] : undefined
      return [Array.isArray(value) ? value.includes(rule.expected) : value === rule.expected, 'Header ' + rule.name + ' matches the expected value'] as const
    }
    case 'TEXT_CONTAINS': return [(sample.text ?? JSON.stringify(sample.body)).includes(rule.expected), 'Response contains the expected text'] as const
  }

  const value = sample.text === '' ? undefined : readPath(sample.body, rule.path)
  switch (rule.type) {
    case 'FIELD_EXISTS': return [value !== undefined, rule.path + ' exists'] as const
    case 'FIELD_TYPE': {
      const type = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value
      return [type === rule.expected, rule.path + ' is ' + rule.expected] as const
    }
    case 'VALUE_EQUALS': return [isDeepStrictEqual(value, rule.expected), rule.path + ' matches the expected JSON value'] as const
    case 'ARRAY_LENGTH': {
      const length = Array.isArray(value) ? value.length : -1
      const match = rule.operator === 'eq' ? length === rule.expected
        : rule.operator === 'gte' ? length >= rule.expected : length <= rule.expected
      return [length >= 0 && match, rule.path + (length < 0 ? ' is not an array' : ' has ' + length + ' items')] as const
    }
  }
}

export function evaluateAssertions(rules: Assertion[], sample: Sample): AssertionResult[] {
  return rules.map((stored) => {
    const parsed = assertionSchema.safeParse(stored)
    if (!parsed.success) {
      return { type: stored.type, label: stored.label, passed: false, message: 'Invalid saved assertion configuration.' }
    }
    const rule = parsed.data
    const [passed, message] = check(rule, sample)
    return { type: rule.type, label: rule.label, passed, message }
  })
}
