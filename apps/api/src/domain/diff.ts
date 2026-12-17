import { anyIndex, parseIgnoredPath, type Change, type Json, type PathSegment } from '@apiwatch/shared'

type Rules = ReadonlyArray<ReadonlyArray<PathSegment>>

function jsonType(value: Json) {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  return typeof value
}

function childRules(rules: Rules, depth: number, segment: string | number) {
  return rules.filter((rule) => rule[depth] === segment || (typeof segment === 'number' && rule[depth] === anyIndex))
}

function isIgnored(rules: Rules, depth: number) {
  return rules.some((rule) => rule.length === depth)
}

function visibleLength(length: number, rules: Rules, depth: number) {
  const ignored = new Set<number>()
  for (const rule of rules) {
    if (rule.length !== depth + 1) continue
    const index = rule[depth]
    if (index === anyIndex) return 0
    if (typeof index === 'number' && index < length) ignored.add(index)
  }
  return length - ignored.size
}

function preview(value: Json, rules: Rules, depth: number): Json {
  if (!rules.length || value === null || typeof value !== 'object') return value

  if (Array.isArray(value)) {
    return value.flatMap((item, index) => {
      const matching = childRules(rules, depth, index)
      return isIgnored(matching, depth + 1) ? [] : [preview(item, matching, depth + 1)]
    })
  }

  return Object.fromEntries(Object.entries(value).flatMap(([key, child]) => {
    const matching = childRules(rules, depth, key)
    return isIgnored(matching, depth + 1) ? [] : [[key, preview(child, matching, depth + 1)] as const]
  }))
}

export function diffJson(baseline: Json, current: Json, maxChanges = Infinity, ignoredPaths: readonly string[] = []): Change[] {
  const changes: Change[] = []
  const rules = ignoredPaths.map(parseIgnoredPath).filter((rule) => rule !== null)

  function compare(before: Json, after: Json, path: string, matching: Rules, depth: number) {
    if (changes.length >= maxChanges || isIgnored(matching, depth)) return
    const type = jsonType(before)
    const nextType = jsonType(after)
    if (type !== nextType) {
      changes.push({ path, kind: 'TYPE_CHANGED', baseline: type, current: nextType })
      return
    }

    if (Array.isArray(before) && Array.isArray(after)) {
      const beforeLength = visibleLength(before.length, matching, depth)
      const afterLength = visibleLength(after.length, matching, depth)
      if (beforeLength !== afterLength) {
        changes.push({ path, kind: 'ARRAY_LENGTH_CHANGED', baseline: beforeLength, current: afterLength })
      }
      for (let index = 0; index < Math.min(before.length, after.length) && changes.length < maxChanges; index++) {
        compare(before[index], after[index], path + '[' + index + ']', childRules(matching, depth, index), depth + 1)
      }
      return
    }

    if (before && after && typeof before === 'object' && typeof after === 'object'
      && !Array.isArray(before) && !Array.isArray(after)) {
      for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
        if (changes.length >= maxChanges) break
        const matchingChild = childRules(matching, depth, key)
        if (isIgnored(matchingChild, depth + 1)) continue
        const childPath = /^[A-Za-z_$][\w$]*$/.test(key)
          ? path + '.' + key
          : path + '[' + JSON.stringify(key) + ']'
        if (!Object.hasOwn(after, key)) {
          changes.push({ path: childPath, kind: 'REMOVED', baseline: preview(before[key], matchingChild, depth + 1) })
        } else if (!Object.hasOwn(before, key)) {
          changes.push({ path: childPath, kind: 'ADDED', current: preview(after[key], matchingChild, depth + 1) })
        } else {
          compare(before[key], after[key], childPath, matchingChild, depth + 1)
        }
      }
      return
    }

    if (before !== after) {
      changes.push({ path, kind: 'VALUE_CHANGED', baseline: before, current: after })
    }
  }

  compare(baseline, current, '$', rules, 0)
  return changes
}
