import { GitCompareArrows } from 'lucide-react'
import { anyIndex, parseIgnoredPath, type Change, type Execution } from '@apiwatch/shared'

const labels: Record<Change['kind'], string> = {
  ADDED: 'Added',
  REMOVED: 'Removed',
  TYPE_CHANGED: 'Type changed',
  VALUE_CHANGED: 'Value changed',
  ARRAY_LENGTH_CHANGED: 'Array length changed',
}

function IgnoreActions({ path, onIgnore }: { path: string; onIgnore: (path: string) => void }) {
  const segments = parseIgnoredPath(path)
  if (!segments) return null
  const wildcard = '$' + segments.map((segment) => {
    if (typeof segment === 'number' || segment === anyIndex) return '[*]'
    return /^[A-Za-z_$][\w$]*$/.test(segment) ? '.' + segment : '[' + JSON.stringify(segment) + ']'
  }).join('')
  return <div className="button-row">
    <button className="button" type="button" onClick={() => onIgnore(path)}>Add exact path</button>
    {segments.some((segment) => typeof segment === 'number') &&
      <button className="button" type="button" onClick={() => onIgnore(wildcard)}>Add array wildcard</button>}
  </div>
}

export function Report({ execution, onIgnore }: { execution: Execution; onIgnore?: (path: string) => void }) {
  const comparison = execution.comparison
  return (
    <section className="panel" aria-labelledby="report-title">
      <h2 id="report-title"><GitCompareArrows size={19} aria-hidden="true" /> Regression report</h2>
      {execution.failure ? <p className="regression">{execution.failure.message}</p>
        : !comparison ? <p className="muted">No active baseline when this run was captured.</p> : <>
        <p className="muted">Compared with baseline v{comparison.baselineVersion}</p>
        {Boolean(comparison.ignoredPaths?.length) && <details><summary>Ignored paths for this run</summary>
          <ul>{comparison.ignoredPaths?.map((path) => <li key={path}><code>{path}</code></li>)}</ul>
        </details>}
        {comparison.statusChange && <p className="regression">Status changed from {comparison.statusChange.baseline} to {comparison.statusChange.current}.</p>}
        {comparison.latencyRegression && <p className="regression">Latency regression: +{comparison.latencyDeltaMs} ms
          {comparison.latencyDeltaPercent !== null && ' (+' + comparison.latencyDeltaPercent.toFixed(1) + '%)'}</p>}
        {comparison.changes.length === 0 && <p>No JSON differences.</p>}
        {comparison.changesTruncated && <p className="muted">Showing the first 200 JSON differences.</p>}
        <ul className="changes">
          {comparison.changes.map((change) => (
            <li key={change.path + change.kind}>
              <span className={'badge ' + change.kind.toLowerCase()}>{labels[change.kind]}</span>
              <code>{change.path}</code>
              <div className="change-values">
                {'baseline' in change && <span><small>Before</small><code>{JSON.stringify(change.baseline)}</code></span>}
                {'current' in change && <span><small>After</small><code>{JSON.stringify(change.current)}</code></span>}
              </div>
              {onIgnore && <IgnoreActions path={change.path} onIgnore={onIgnore} />}
            </li>
          ))}
        </ul>
      </>}
    </section>
  )
}
