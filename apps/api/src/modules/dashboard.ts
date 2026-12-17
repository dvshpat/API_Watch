import { Router } from 'express'
import type { Types } from 'mongoose'
import type { DashboardSummary, ExecutionReport, RecentRegression } from '@apiwatch/shared'
import { EndpointModel, ExecutionModel, ProjectModel, executionView } from '../db/models'
import { HttpError, objectId, userId } from '../middleware/http'

export const dashboard = Router()

dashboard.get('/dashboard', async (request, response) => {
  const projects = await ProjectModel.find({ ownerId: userId(request) }).select('name').lean()
  const endpoints = await EndpointModel.find({ projectId: { $in: projects.map((project) => project._id) } })
    .select('name projectId').lean()

  const projectNames = new Map(projects.map((project) => [project._id.toString(), project.name]))
  const endpointsById = new Map(endpoints.map((endpoint) => [endpoint._id.toString(), endpoint]))
  const failedAssertions = {
    $size: {
      $filter: {
        input: { $ifNull: ['$assertionResults', []] },
        as: 'result',
        cond: { $eq: ['$$result.passed', false] },
      },
    },
  }
  const rows = endpoints.length ? await ExecutionModel.aggregate<{
    _id: Types.ObjectId
    endpointId: Types.ObjectId
    createdAt: Date
    failureCode: RecentRegression['failureCode']
    statusChanged: boolean
    latencyRegression: boolean
    jsonChanges: number
    changesTruncated: boolean
    failedAssertions: number
  }>([
    { $match: {
      endpointId: { $in: endpoints.map((endpoint) => endpoint._id) },
      $or: [
        { 'failure.code': { $exists: true } },
        { 'comparison.statusChange.baseline': { $exists: true } },
        { 'comparison.latencyRegression': true },
        { 'comparison.changes.0': { $exists: true } },
        { 'assertionResults.passed': false },
      ],
    } },
    { $sort: { createdAt: -1, _id: -1 } },
    { $limit: 10 },
    { $project: {
      endpointId: 1,
      createdAt: 1,
      failureCode: { $ifNull: ['$failure.code', null] },
      statusChanged: { $ne: [{ $ifNull: ['$comparison.statusChange', null] }, null] },
      latencyRegression: { $ifNull: ['$comparison.latencyRegression', false] },
      jsonChanges: { $size: { $ifNull: ['$comparison.changes', []] } },
      changesTruncated: { $ifNull: ['$comparison.changesTruncated', false] },
      failedAssertions,
    } },
  ]) : []

  const summary: DashboardSummary = {
    projectCount: projects.length,
    endpointCount: endpoints.length,
    recentRegressions: rows.map(({ _id, endpointId, createdAt, ...signals }) => {
      const endpoint = endpointsById.get(endpointId.toString())!
      return {
        executionId: _id.toString(),
        endpointName: endpoint.name,
        projectName: projectNames.get(endpoint.projectId.toString())!,
        createdAt: createdAt.toISOString(),
        ...signals,
      }
    }),
  }
  response.json(summary)
})

dashboard.get('/reports/:executionId', async (request, response) => {
  const run = await ExecutionModel.findById(objectId(request.params.executionId))
  if (!run) throw new HttpError(404, 'Report not found.')
  const endpoint = await EndpointModel.findById(run.endpointId).select('name projectId').lean()
  if (!endpoint) throw new HttpError(404, 'Report not found.')
  const project = await ProjectModel.findOne({ _id: endpoint.projectId, ownerId: userId(request) }).select('name').lean()
  if (!project) throw new HttpError(404, 'Report not found.')

  const report: ExecutionReport = {
    project: { id: project._id.toString(), name: project.name },
    endpoint: { id: endpoint._id.toString(), name: endpoint.name },
    execution: executionView(run),
  }
  response.json(report)
})
