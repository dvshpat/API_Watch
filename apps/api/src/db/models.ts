import { model, Schema } from 'mongoose'
import type { Comparison, Json, Scenario } from '@apiwatch/shared'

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
  baselineExecutionIds: { type: [Schema.Types.ObjectId], default: [] },
}, { timestamps: true })
export const EndpointModel = model('Endpoint', endpoint)

const execution = new Schema({
  endpointId: { type: Schema.Types.ObjectId, required: true },
  scenario: { type: String, required: true, enum: ['stable', 'changed'] },
  status: { type: Number, required: true },
  durationMs: { type: Number, required: true },
  body: { type: Schema.Types.Mixed, required: true },
  comparison: { type: Schema.Types.Mixed, default: null },
}, { timestamps: true })
execution.index({ endpointId: 1, createdAt: -1, _id: -1 })
export const ExecutionModel = model('Execution', execution)

export function executionView(record: InstanceType<typeof ExecutionModel>) {
  return {
    id: record.id as string,
    scenario: record.scenario as Scenario,
    status: record.status,
    durationMs: record.durationMs,
    body: record.body as Json,
    comparison: record.comparison as Comparison | null,
    createdAt: record.createdAt.toISOString(),
  }
}

