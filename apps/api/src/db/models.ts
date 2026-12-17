import { model, Schema } from 'mongoose'
import type { AssertionResult, Comparison, Execution, ExecutionFailure, ExecutionSummary, Json } from '@apiwatch/shared'

export const UserModel = model('User', new Schema({
  email: { type: String, required: true, unique: true },
  displayName: { type: String, required: true },
  passwordHash: { type: String, required: true },
}, { timestamps: true }))

export const SessionModel = model('Session', new Schema({
  tokenHash: { type: String, required: true, unique: true },
  userId: { type: Schema.Types.ObjectId, required: true, index: true },
  expiresAt: { type: Date, required: true, expires: 0 },
}))

const project = new Schema({
  ownerId: { type: Schema.Types.ObjectId, required: true },
  name: { type: String, required: true },
  description: { type: String, default: '' },
}, { timestamps: true })
project.index({ ownerId: 1, createdAt: -1, _id: -1 })
export const ProjectModel = model('Project', project)

const endpoint = new Schema({
  projectId: { type: Schema.Types.ObjectId, required: true, index: true },
  name: { type: String, required: true },
  request: { type: Schema.Types.Mixed, default: null },
  baselineExecutionIds: { type: [Schema.Types.ObjectId], default: [] },
  activeBaselineVersion: Number,
  ignoredPaths: { type: [String], default: [] },
  assertions: { type: [Schema.Types.Mixed], default: [] },
}, { timestamps: true })
export const EndpointModel = model('Endpoint', endpoint)

const execution = new Schema({
  endpointId: { type: Schema.Types.ObjectId, required: true },
  scenario: { type: String, required: true, enum: ['stable', 'changed', 'http'] },
  status: { type: Number, default: null },
  durationMs: { type: Number, required: true },
  body: { type: Schema.Types.Mixed, default: null },
  responseBytes: { type: Number, default: null },
  failure: { type: Schema.Types.Mixed, default: null },
  assertionResults: { type: [Schema.Types.Mixed], default: [] },
  comparison: { type: Schema.Types.Mixed, default: null },
}, { timestamps: true })
execution.index({ endpointId: 1, createdAt: -1, _id: -1 })
export const ExecutionModel = model('Execution', execution)

export function executionSummary(record: InstanceType<typeof ExecutionModel>): ExecutionSummary {
  return {
    id: record.id,
    scenario: record.scenario,
    status: record.status ?? null,
    durationMs: record.durationMs,
    responseBytes: record.responseBytes ?? null,
    failure: (record.failure ?? null) as ExecutionFailure | null,
    createdAt: record.createdAt.toISOString(),
  }
}

export function executionView(record: InstanceType<typeof ExecutionModel>): Execution {
  return {
    ...executionSummary(record),
    body: (record.body ?? null) as Json,
    assertionResults: (record.assertionResults ?? []) as AssertionResult[],
    comparison: (record.comparison ?? null) as Comparison | null,
  }
}
