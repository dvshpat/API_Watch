import type { ErrorRequestHandler, Request } from 'express'
import { isValidObjectId, Types } from 'mongoose'
import { ZodError } from 'zod'

export class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
  }
}

export function objectId(value: string | string[] | undefined) {
  if (typeof value !== 'string' || !isValidObjectId(value)) {
    throw new HttpError(404, 'Resource not found.')
  }
  return new Types.ObjectId(value)
}

export function userId(request: Request): Types.ObjectId {
  if (!request.userId) throw new HttpError(401, 'Sign in to continue.')
  return request.userId
}

export const handleError: ErrorRequestHandler = (error, _request, response, next) => {
  if (response.headersSent) return next(error)
  if (error instanceof ZodError) {
    const issue = error.issues[0]
    response.status(400).json({ message: issue?.message ?? 'Invalid request.' })
  } else if (error instanceof HttpError) {
    response.status(error.status).json({ message: error.message })
  } else if (error?.type === 'entity.parse.failed') {
    response.status(400).json({ message: 'Invalid JSON.' })
  } else if (error?.type === 'entity.too.large') {
    response.status(413).json({ message: 'Request is too large.' })
  } else {
    console.error('API request failed', { error: error?.name })
    response.status(500).json({ message: 'Something went wrong. Try again.' })
  }
}

