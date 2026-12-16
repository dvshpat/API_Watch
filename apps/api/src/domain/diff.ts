import type { Change, Json } from '@apiwatch/shared'

function jsonType(value: Json) {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  return typeof value
}

export function diffJson(baseline: Json, current: Json): Change[] {
  const changes: Change[] = []

  function compare(before: Json, after: Json, path: string) {
    const type = jsonType(before)
    const nextType = jsonType(after)
    if (type !== nextType) {
      changes.push({ path, kind: 'TYPE_CHANGED', baseline: type, current: nextType })
      return
    }

    if (Array.isArray(before) && Array.isArray(after)) {
      if (before.length !== after.length) {
        changes.push({ path, kind: 'ARRAY_LENGTH_CHANGED', baseline: before.length, current: after.length })
      }
      for (let index = 0; index < Math.min(before.length, after.length); index++) {
        compare(before[index], after[index], path + '[' + index + ']')
      }
      return
    }

    if (before && after && typeof before === 'object' && typeof after === 'object'
      && !Array.isArray(before) && !Array.isArray(after)) {
      for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
        const childPath = /^[A-Za-z_$][\w$]*$/.test(key)
          ? path + '.' + key
          : path + '[' + JSON.stringify(key) + ']'
        if (!Object.hasOwn(after, key)) {
          changes.push({ path: childPath, kind: 'REMOVED', baseline: before[key] })
        } else if (!Object.hasOwn(before, key)) {
          changes.push({ path: childPath, kind: 'ADDED', current: after[key] })
        } else {
          compare(before[key], after[key], childPath)
        }
      }
      return
    }

    if (before !== after) {
      changes.push({ path, kind: 'VALUE_CHANGED', baseline: before, current: after })
    }
  }

  compare(baseline, current, '$')
  return changes
}

