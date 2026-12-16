export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
  }
}

export async function api<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch('/api/v1' + path, body === undefined ? undefined : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!response.ok) {
    const error = await response.json().catch(() => null)
    throw new ApiError(response.status, typeof error?.message === 'string' ? error.message : 'Request failed.')
  }
  if (response.status === 204) return undefined as T
  return response.json()
}

