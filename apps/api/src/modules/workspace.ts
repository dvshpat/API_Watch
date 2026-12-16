import { Router, type Request } from 'express'
import { rateLimit } from 'express-rate-limit'
import { endpointSchema, projectSchema, runSchema, type Endpoint, type Project } from '@apiwatch/shared'
import { EndpointModel, ExecutionModel, ProjectModel, executionView } from '../db/models'
import { compareSamples, demoSample } from '../domain/demo'
import { HttpError, objectId, userId } from '../middleware/http'
import { requireAuth } from './auth'

function projectView(project: InstanceType<typeof ProjectModel>): Project {
  return { id: project.id, name: project.name, description: project.description }
}

function endpointView(endpoint: InstanceType<typeof EndpointModel>): Endpoint {
  const executionId = endpoint.baselineExecutionIds.at(-1)
  return {
    id: endpoint.id,
    name: endpoint.name,
    baseline: executionId ? { executionId: executionId.toString(), version: endpoint.baselineExecutionIds.length } : null,
  }
}

async function ownedProject(request: Request) {
  const project = await ProjectModel.findOne({ _id: objectId(request.params.projectId), ownerId: userId(request) })
  if (!project) throw new HttpError(404, 'Project not found.')
  return project
}

async function ownedEndpoint(request: Request) {
  const projectIds = await ProjectModel.find({ ownerId: userId(request) }).distinct('_id')
  const endpoint = await EndpointModel.findOne({
    _id: objectId(request.params.endpointId),
    projectId: { $in: projectIds },
  })
  if (!endpoint) throw new HttpError(404, 'Endpoint not found.')
  return endpoint
}

const limitRuns = rateLimit({
  windowMs: 60_000,
  limit: 30,
  keyGenerator: (request) => userId(request).toString(),
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { message: 'Too many runs. Try again in a minute.' },
})

export const workspace = Router()

workspace.use(requireAuth)

workspace.get('/projects', async (request, response) => {
  const projects = await ProjectModel.find({ ownerId: userId(request) }).sort({ createdAt: -1, _id: -1 })
  response.json(projects.map(projectView))
})

workspace.post('/projects', async (request, response) => {
  const input = projectSchema.parse(request.body)
  const project = await ProjectModel.create({ ...input, ownerId: userId(request) })
  response.status(201).json(projectView(project))
})

workspace.get('/projects/:projectId', async (request, response) => {
  response.json(projectView(await ownedProject(request)))
})

workspace.get('/projects/:projectId/endpoints', async (request, response) => {
  const project = await ownedProject(request)
  const endpoints = await EndpointModel.find({ projectId: project._id }).sort({ createdAt: -1, _id: -1 })
  response.json(endpoints.map(endpointView))
})

workspace.post('/projects/:projectId/endpoints', async (request, response) => {
  const project = await ownedProject(request)
  const input = endpointSchema.parse(request.body)
  const endpoint = await EndpointModel.create({ ...input, projectId: project._id })
  response.status(201).json(endpointView(endpoint))
})

workspace.get('/endpoints/:endpointId', async (request, response) => {
  response.json(endpointView(await ownedEndpoint(request)))
})

workspace.get('/endpoints/:endpointId/executions', async (request, response) => {
  const endpoint = await ownedEndpoint(request)
  const runs = await ExecutionModel.find({ endpointId: endpoint._id }).sort({ createdAt: -1, _id: -1 }).limit(30)
  response.json(runs.map(executionView))
})

workspace.post('/endpoints/:endpointId/run', limitRuns, async (request, response) => {
  const endpoint = await ownedEndpoint(request)
  const { scenario } = runSchema.parse(request.body)
  const sample = demoSample(scenario)
  const baseline = endpointView(endpoint).baseline
  let comparison = null

  if (baseline) {
    const record = await ExecutionModel.findOne({ _id: baseline.executionId, endpointId: endpoint._id })
    if (!record) throw new HttpError(409, 'The active baseline is unavailable.')
    comparison = compareSamples(executionView(record), sample, baseline.version)
  }

  const run = await ExecutionModel.create({ endpointId: endpoint._id, scenario, ...sample, comparison })
  response.status(201).json(executionView(run))
})

workspace.post('/endpoints/:endpointId/executions/:executionId/baseline', async (request, response) => {
  const endpoint = await ownedEndpoint(request)
  const executionId = objectId(request.params.executionId)
  const run = await ExecutionModel.exists({ _id: executionId, endpointId: endpoint._id })
  if (!run) throw new HttpError(404, 'Execution not found.')

  // An atomic append keeps baseline numbering consistent across simultaneous promotions.
  const updated = await EndpointModel.findOneAndUpdate({
    _id: endpoint._id,
    'baselineExecutionIds.999': { $exists: false },
    $expr: { $ne: [{ $ifNull: [{ $arrayElemAt: ['$baselineExecutionIds', -1] }, null] }, executionId] },
  }, { $push: { baselineExecutionIds: executionId } }, { returnDocument: 'after' })

  if (updated) {
    response.json(endpointView(updated))
    return
  }

  const latest = await ownedEndpoint(request)
  if (!latest.baselineExecutionIds.at(-1)?.equals(executionId)) {
    throw new HttpError(409, 'Baseline version limit reached. Create a new endpoint to continue.')
  }
  response.json(endpointView(latest))
})

