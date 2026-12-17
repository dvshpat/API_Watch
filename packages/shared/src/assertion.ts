import { z } from 'zod'
import { headerName, headerValue, isSensitiveHeader, jsonSchema } from './request.js'

const label = { label: z.string().trim().min(1).max(100) }
const status = z.number().int().min(100).max(599)
const path = z.string().max(250).regex(/^\$(?:\.[A-Za-z_$][\w$-]*|\[(?:0|[1-9]\d{0,8})\])*$/, 'Use a JSON path like $.user.id or $.items[0].')
export const jsonTypes = ['null', 'boolean', 'number', 'string', 'array', 'object'] as const
export const arrayOperators = ['eq', 'gte', 'lte'] as const

export const assertionSchema = z.discriminatedUnion('type', [
  z.object({ ...label, type: z.literal('STATUS_EQUALS'), expected: status }),
  z.object({ ...label, type: z.literal('STATUS_IN_RANGE'), min: status, max: status }),
  z.object({ ...label, type: z.literal('LATENCY_BELOW'), expectedMs: z.number().int().min(1).max(30_000) }),
  z.object({ ...label, type: z.literal('HEADER_EXISTS'), name: headerName }),
  z.object({ ...label, type: z.literal('HEADER_EQUALS'), name: headerName, expected: headerValue.max(512) }),
  z.object({ ...label, type: z.literal('FIELD_EXISTS'), path }),
  z.object({ ...label, type: z.literal('FIELD_TYPE'), path, expected: z.enum(jsonTypes) }),
  z.object({ ...label, type: z.literal('VALUE_EQUALS'), path, expected: jsonSchema }),
  z.object({ ...label, type: z.literal('ARRAY_LENGTH'), path, operator: z.enum(arrayOperators), expected: z.number().int().min(0).max(50_000) }),
  z.object({ ...label, type: z.literal('TEXT_CONTAINS'), expected: z.string().min(1).max(512) }),
]).superRefine((rule, ctx) => {
  if (rule.type === 'STATUS_IN_RANGE' && rule.min > rule.max) {
    ctx.addIssue({ code: 'custom', message: 'Minimum status must be at most maximum status.' })
  }
  if (rule.type === 'HEADER_EQUALS' && isSensitiveHeader(rule.name)) {
    ctx.addIssue({ code: 'custom', message: 'Use a presence check for sensitive headers.' })
  }
})

export const assertionsSchema = z.array(assertionSchema).max(25)
export type Assertion = z.output<typeof assertionSchema>
export type AssertionResult = { type: Assertion['type']; label: string; passed: boolean; message: string }
