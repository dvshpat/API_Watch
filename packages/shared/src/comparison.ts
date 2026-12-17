import { z } from 'zod'

export const anyIndex = Symbol('any array index')
export type PathSegment = string | number | typeof anyIndex

export function parseIgnoredPath(path: string): PathSegment[] | null {
  if (!path.startsWith('$') || path.length > 512) return null
  const tokens = /\.([A-Za-z_$][\w$]*)|\[(\*|0|[1-9]\d{0,8}|"(?:[^"\\\u0000-\u001f]|\\(?:["\\/bfnrt]|u[0-9A-Fa-f]{4}))*")\]/y
  const segments: PathSegment[] = []
  let end = 1
  while (end < path.length) {
    tokens.lastIndex = end
    const token = tokens.exec(path)
    if (!token || segments.length >= 32) return null
    const [, property, bracket] = token
    segments.push(property ?? (bracket === '*' ? anyIndex : bracket.startsWith('"') ? JSON.parse(bracket) as string : Number(bracket)))
    end = tokens.lastIndex
  }
  return segments.length ? segments : null
}

export const comparisonSettingsSchema = z.object({
  ignoredPaths: z.array(z.string().trim().refine((path) => parseIgnoredPath(path) !== null,
    'Use a JSON path such as $.timestamp, $.items[0].id, or $.items[*].id.')).max(40)
    .transform((paths) => [...new Set(paths)]),
})

export type BaselineVersion = { version: number; executionId: string; capturedAt: string | null }
