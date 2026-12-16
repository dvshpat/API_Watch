import { z } from 'zod'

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
})

export const runSchema = z.object({
  scenario: z.enum(['stable', 'changed']),
})

export type User = { id: string; email: string; displayName: string }
export type Project = z.output<typeof projectSchema> & { id: string }
export type Endpoint = z.output<typeof endpointSchema> & {
  id: string
  baseline: { executionId: string; version: number } | null
}
export type Scenario = z.infer<typeof runSchema>['scenario']
export type Json = null | boolean | number | string | Json[] | { [key: string]: Json }

export type Change =
  | { path: string; kind: 'ADDED'; current: Json }
  | { path: string; kind: 'REMOVED'; baseline: Json }
  | { path: string; kind: 'TYPE_CHANGED' | 'VALUE_CHANGED' | 'ARRAY_LENGTH_CHANGED'; baseline: Json; current: Json }

export type Comparison = {
  baselineVersion: number
  changes: Change[]
  latencyDeltaMs: number
  latencyDeltaPercent: number | null
  latencyRegression: boolean
}

export type Execution = {
  id: string
  scenario: Scenario
  status: number
  durationMs: number
  body: Json
  createdAt: string
  comparison: Comparison | null
}

