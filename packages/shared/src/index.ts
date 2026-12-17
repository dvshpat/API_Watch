import { z } from 'zod'
import { httpRequestSchema, type ExecutionFailure, type HttpRequest, type Json } from './request.js'
import type { Assertion, AssertionResult } from './assertion.js'
import type { BaselineVersion } from './comparison.js'

export * from './request.js'
export * from './assertion.js'
export * from './comparison.js'

export const loginSchema = z.object({
  email: z.email().trim().toLowerCase().max(254),
  password: z.string().min(1).max(128),
})

export const registerSchema = loginSchema.extend({
  displayName: z.string().trim().min(1).max(80),
  password: z.string().min(12, 'Use at least 12 characters.').max(128),
})

export const projectSchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(500).default(''),
})

export const endpointSchema = z.object({
  name: z.string().trim().min(1).max(80),
  request: httpRequestSchema.optional(),
})

export const runSchema = z.object({
  scenario: z.enum(['stable', 'changed']).optional(),
})

export type User = { id: string; email: string; displayName: string }
export type Project = z.output<typeof projectSchema> & { id: string }
export type Endpoint = {
  name: string
  request: HttpRequest | null
  assertions: Assertion[]
  id: string
  ignoredPaths: string[]
  baseline: Pick<BaselineVersion, 'executionId' | 'version'> | null
}
export type Scenario = NonNullable<z.infer<typeof runSchema>['scenario']>

export type Change =
  | { path: string; kind: 'ADDED'; current: Json }
  | { path: string; kind: 'REMOVED'; baseline: Json }
  | { path: string; kind: 'TYPE_CHANGED' | 'VALUE_CHANGED' | 'ARRAY_LENGTH_CHANGED'; baseline: Json; current: Json }

export type Comparison = {
  baselineVersion: number
  changes: Change[]
  changesTruncated?: boolean
  ignoredPaths?: string[]
  statusChange?: { baseline: number; current: number }
  latencyDeltaMs: number
  latencyDeltaPercent: number | null
  latencyRegression: boolean
}

export type ExecutionSummary = {
  id: string
  scenario: Scenario | 'http'
  status: number | null
  durationMs: number
  responseBytes: number | null
  failure: ExecutionFailure | null
  createdAt: string
}

export type Execution = ExecutionSummary & {
  body: Json
  assertionResults: AssertionResult[]
  comparison: Comparison | null
}

export type RecentRegression = {
  executionId: string
  projectName: string
  endpointName: string
  createdAt: string
  failureCode: ExecutionFailure['code'] | null
  statusChanged: boolean
  latencyRegression: boolean
  jsonChanges: number
  changesTruncated: boolean
  failedAssertions: number
}

export type DashboardSummary = {
  projectCount: number
  endpointCount: number
  recentRegressions: RecentRegression[]
}

export type ExecutionReport = {
  project: Pick<Project, 'id' | 'name'>
  endpoint: Pick<Endpoint, 'id' | 'name'>
  execution: Execution
}
