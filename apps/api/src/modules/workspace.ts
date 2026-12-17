import { Router, type Request } from 'express'
import { z } from 'zod'
import { rateLimit } from 'express-rate-limit'
import { assertionsSchema, comparisonSettingsSchema, endpointSchema, httpRequestSchema, projectSchema, runSchema, type Assertion, type BaselineVersion, type Endpoint, type Project } from '@apiwatch/shared'
import { EndpointModel, ExecutionModel, ProjectModel, executionSummary, executionView } from '../db/models'
import { evaluateAssertions } from '../domain/assertions'
import { executeHttp, redactBody } from '../infrastructure/http/execute'
import { outboundPolicy, prepareHeaders, prepareRequest, requestView, type StoredRequest } from '../infrastructure/http/request-settings'
import { ExecutionError } from '../infrastructure/http/target'
import { compareSamples, demoSample } from '../domain/demo'
import { HttpError, objectId, userId } from '../middleware/http'
import { requireAuth } from './auth'
import { dashboard } from './dashboard'

function projectView(project: InstanceType<typeof ProjectModel>): Project {
  return { id: project.id, name: project.name, description: project.description }
}

function endpointView(endpoint: InstanceType<typeof EndpointModel>): Endpoint {
  const version = endpoint.activeBaselineVersion ?? endpoint.baselineExecutionIds.length
  const executionId = endpoint.baselineExecutionIds[version - 1]
  return {
    id: endpoint.id,
    name: endpoint.name,
    request: endpoint.request ? requestView(endpoint.request as StoredRequest) : null,
    assertions: (endpoint.assertions ?? []) as Assertion[],
    ignoredPaths: endpoint.ignoredPaths,
    baseline: executionId ? { executionId: executionId.toString(), version } : null,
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
workspace.use(dashboard)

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
  const setting = input.request ? prepareRequest(input.request) : null
  const endpoint = await EndpointModel.create({ name: input.name, request: setting, projectId: project._id })
  response.status(201).json(endpointView(endpoint))
})

workspace.get('/endpoints/:endpointId', async (request, response) => {
  response.json(endpointView(await ownedEndpoint(request)))
})

workspace.get('/endpoints/:endpointId/executions', async (request, response) => {
  const endpoint = await ownedEndpoint(request)
  const runs = await ExecutionModel.find({ endpointId: endpoint._id }).select('-body -comparison -assertionResults').sort({ createdAt: -1, _id: -1 }).limit(30)
  response.json(runs.map(executionSummary))
})

workspace.get('/endpoints/:endpointId/executions/:executionId', async (request, response) => {
  const endpoint = await ownedEndpoint(request)
  const run = await ExecutionModel.findOne({ _id: objectId(request.params.executionId), endpointId: endpoint._id })
  if (!run) throw new HttpError(404, 'Execution not found.')
  response.json(executionView(run))
})

workspace.patch('/endpoints/:endpointId', async (request, response) => {
  const endpoint = await ownedEndpoint(request)
  if (!endpoint.request) throw new HttpError(409, 'Create a configurable endpoint to send HTTP requests.')
  const setting = prepareRequest(httpRequestSchema.parse(request.body), endpoint.request as StoredRequest)
  const updated = await EndpointModel.findByIdAndUpdate(endpoint._id, { $set: { request: setting } }, { returnDocument: 'after' })
  if (!updated) throw new HttpError(404, 'Endpoint not found.')
  response.json(endpointView(updated))
})

workspace.put('/endpoints/:endpointId/assertions', async (request, response) => {
  const endpoint = await ownedEndpoint(request)
  const assertions = assertionsSchema.parse(request.body?.assertions)
  const updated = await EndpointModel.findByIdAndUpdate(endpoint._id, { $set: { assertions } }, { returnDocument: 'after' })
  if (!updated) throw new HttpError(404, 'Endpoint not found.')
  response.json(endpointView(updated))
})

workspace.put('/endpoints/:endpointId/comparison-settings', async (request, response) => {
  const endpoint = await ownedEndpoint(request)
  const { ignoredPaths } = comparisonSettingsSchema.parse(request.body)
  const updated = await EndpointModel.findByIdAndUpdate(endpoint._id, { $set: { ignoredPaths } }, { returnDocument: 'after' })
  if (!updated) throw new HttpError(404, 'Endpoint not found.')
  response.json(endpointView(updated))
})

workspace.get('/endpoints/:endpointId/baselines', async (request, response) => {
  const endpoint = await ownedEndpoint(request)
  const rows = await ExecutionModel.find({ endpointId: endpoint._id, _id: { $in: endpoint.baselineExecutionIds } })
    .select('createdAt').lean()
  const capturedAt = new Map(rows.map((row) => [row._id.toString(), row.createdAt.toISOString()]))
  const versions: BaselineVersion[] = endpoint.baselineExecutionIds.map((id, index) => ({
    version: index + 1, executionId: id.toString(), capturedAt: capturedAt.get(id.toString()) ?? null,
  }))
  response.json(versions.reverse())
})

workspace.post('/endpoints/:endpointId/baselines/:version/activate', async (request, response) => {
  const endpoint = await ownedEndpoint(request)
  const parsed = z.string().regex(/^[1-9][0-9]{0,3}$/).safeParse(request.params.version)
  const version = parsed.success ? Number(parsed.data) : 0
  const executionId = endpoint.baselineExecutionIds[version - 1]
  if (!executionId || !await ExecutionModel.exists({ _id: executionId, endpointId: endpoint._id })) {
    throw new HttpError(404, 'Baseline version not found.')
  }
  const updated = await EndpointModel.findByIdAndUpdate(endpoint._id, { $set: { activeBaselineVersion: version } }, { returnDocument: 'after' })
  if (!updated) throw new HttpError(404, 'Endpoint not found.')
  response.json(endpointView(updated))
})

workspace.post('/endpoints/:endpointId/run', limitRuns, async (request, response) => {
  const endpoint = await ownedEndpoint(request)
  const { scenario = 'stable' } = runSchema.parse(request.body ?? {})
  const setting = endpoint.request as StoredRequest | null
  let sample = demoSample(scenario)
  let secrets: string[] = []

  if (setting) {
    const outgoing = prepareHeaders(setting)
    secrets = outgoing.secrets
    const started = performance.now()
    try {
      sample = await executeHttp(setting, outgoing.headers, outboundPolicy)
    } catch (error) {
      if (!(error instanceof ExecutionError)) throw error
      const run = await ExecutionModel.create({
        endpointId: endpoint._id, scenario: 'http', durationMs: Math.round(performance.now() - started),
        failure: { code: error.code, message: error.message },
      })
      response.status(201).json(executionView(run))
      return
    }
  }

  const assertionResults = evaluateAssertions((endpoint.assertions ?? []) as Assertion[], sample)
  const body = redactBody(sample.body, secrets)
  const baseline = endpointView(endpoint).baseline
  let comparison = null
  if (baseline) {
    const record = await ExecutionModel.findOne({ _id: baseline.executionId, endpointId: endpoint._id })
    if (!record || typeof record.status !== 'number') throw new HttpError(409, 'The active baseline is unavailable.')
    comparison = compareSamples({ ...executionView(record), status: record.status }, { ...sample, body }, baseline.version, endpoint.ignoredPaths)
  }

  const run = await ExecutionModel.create({
    endpointId: endpoint._id, scenario: setting ? 'http' : scenario, status: sample.status,
    durationMs: sample.durationMs, responseBytes: sample.responseBytes, body, assertionResults, comparison,
  })
  response.status(201).json(executionView(run))
})

workspace.post('/endpoints/:endpointId/executions/:executionId/baseline', async (request, response) => {
  const endpoint = await ownedEndpoint(request)
  const executionId = objectId(request.params.executionId)
  const run = await ExecutionModel.findOne({ _id: executionId, endpointId: endpoint._id })
  if (!run) throw new HttpError(404, 'Execution not found.')
  const result = executionView(run)
  if (!result.status || result.status < 200 || result.status >= 300 || result.assertionResults.some((assertion) => !assertion.passed)) {
    throw new HttpError(409, 'A baseline requires a successful response and passing assertions.')
  }

  // Append the snapshot and select it in the same document update.
  const activeIndex = { $subtract: [{ $ifNull: ['$activeBaselineVersion', { $size: '$baselineExecutionIds' }] }, 1] }
  const updated = await EndpointModel.findOneAndUpdate({
    _id: endpoint._id,
    'baselineExecutionIds.999': { $exists: false },
    $expr: { $ne: [{ $ifNull: [{ $arrayElemAt: ['$baselineExecutionIds', activeIndex] }, null] }, executionId] },
  }, [
    { $set: { baselineExecutionIds: { $concatArrays: ['$baselineExecutionIds', [executionId]] } } },
    { $set: { activeBaselineVersion: { $size: '$baselineExecutionIds' } } },
  ], { returnDocument: 'after', updatePipeline: true })

  if (updated) {
    response.json(endpointView(updated))
    return
  }

  const latest = await ownedEndpoint(request)
  if (latest.baselineExecutionIds.length >= 1000 && endpointView(latest).baseline?.executionId !== executionId.toString()) {
    throw new HttpError(409, 'Baseline version limit reached. Create a new endpoint to continue.')
  }
  response.json(endpointView(latest))
})
