import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, GitCompareArrows, Play } from 'lucide-react'
import { Link, useParams } from 'react-router'
import type { Change, Endpoint, Execution, Scenario } from '@apiwatch/shared'
import { api } from './api'
import { ErrorMessage } from './workspace'

const labels: Record<Change['kind'], string> = {
  ADDED: 'Added',
  REMOVED: 'Removed',
  TYPE_CHANGED: 'Type changed',
  VALUE_CHANGED: 'Value changed',
  ARRAY_LENGTH_CHANGED: 'Array length changed',
}

function Report({ execution }: { execution: Execution }) {
  const comparison = execution.comparison
  return (
    <section className="panel" aria-labelledby="report-title">
      <h2 id="report-title"><GitCompareArrows size={19} aria-hidden="true" /> Regression report</h2>
      {!comparison ? <p className="muted">No active baseline when this run was captured.</p> : <>
        <p className="muted">Compared with baseline v{comparison.baselineVersion}</p>
        {comparison.latencyRegression && <p className="regression">Latency regression: +{comparison.latencyDeltaMs} ms
          {comparison.latencyDeltaPercent !== null && ' (+' + comparison.latencyDeltaPercent.toFixed(1) + '%)'}</p>}
        {comparison.changes.length === 0 && <p>No JSON differences.</p>}
        <ul className="changes">
          {comparison.changes.map((change) => (
            <li key={change.path + change.kind}>
              <span className={'badge ' + change.kind.toLowerCase()}>{labels[change.kind]}</span>
              <code>{change.path}</code>
              <div className="change-values">
                {'baseline' in change && <span><small>Before</small><code>{JSON.stringify(change.baseline)}</code></span>}
                {'current' in change && <span><small>After</small><code>{JSON.stringify(change.current)}</code></span>}
              </div>
            </li>
          ))}
        </ul>
      </>}
    </section>
  )
}

export function EndpointPage() {
  const { projectId, endpointId } = useParams()
  return <EndpointWorkspace key={endpointId} projectId={projectId!} endpointId={endpointId!} />
}

function EndpointWorkspace({ projectId, endpointId }: { projectId: string; endpointId: string }) {
  const path = '/endpoints/' + endpointId
  const queryClient = useQueryClient()
  const [scenario, setScenario] = useState<Scenario>('stable')
  const [selectedId, setSelectedId] = useState<string>()
  const endpointKey = ['endpoint', endpointId]
  const historyKey = ['executions', endpointId]
  const endpoint = useQuery({ queryKey: endpointKey, queryFn: () => api<Endpoint>(path) })
  const history = useQuery({ queryKey: historyKey, queryFn: () => api<Execution[]>(path + '/executions'), enabled: endpoint.isSuccess })
  const run = useMutation({
    mutationFn: (mode: Scenario) => api<Execution>(path + '/run', { scenario: mode }),
    onSuccess: (execution) => {
      queryClient.setQueryData<Execution[]>(historyKey, (records) =>
        [execution, ...(records ?? []).filter((item) => item.id !== execution.id)].slice(0, 30))
      setSelectedId(execution.id)
      void queryClient.invalidateQueries({ queryKey: historyKey })
    },
  })
  const promote = useMutation({
    mutationFn: (id: string) => api<Endpoint>(path + '/executions/' + id + '/baseline', {}),
    onSuccess: (updated) => {
      queryClient.setQueryData(endpointKey, updated)
      void queryClient.invalidateQueries({ queryKey: ['endpoints', projectId] })
    },
  })
  const execution = history.data?.find((item) => item.id === selectedId) ?? history.data?.[0]
  const baseline = endpoint.data?.baseline

  return (
    <>
      <Link className="back-link" to={'/projects/' + projectId}><ArrowLeft size={16} aria-hidden="true" /> Back to project</Link>
      {endpoint.isPending && <p role="status">Loading endpoint…</p>}
      <ErrorMessage error={endpoint.error} />
      {endpoint.data && <>
        <header className="page-heading">
          <div className="eyebrow">Synthetic endpoint</div>
          <h1>{endpoint.data.name}</h1>
          <p className="muted">Run a sample response, save a baseline, then compare a changed response.</p>
        </header>
        <section className="panel runner" aria-label="Run endpoint">
          <form onSubmit={(event) => { event.preventDefault(); run.mutate(scenario) }}>
            <label>Response scenario<select value={scenario} onChange={(event) => setScenario(event.target.value as Scenario)}>
              <option value="stable">Stable profile</option>
              <option value="changed">Changed profile</option>
            </select></label>
            <button className="button primary" disabled={run.isPending || promote.isPending}>
              <Play size={15} aria-hidden="true" /> {run.isPending ? 'Running…' : 'Run sample'}
            </button>
          </form>
          <span className="badge" role="status">{baseline ? 'Active baseline v' + baseline.version : 'No baseline'}</span>
          <ErrorMessage error={run.error} />
        </section>
        {history.isPending && <p role="status">Loading runs…</p>}
        <ErrorMessage error={history.error} />
        {execution ? <>
          <div className="split result-grid">
            <section className="panel" aria-labelledby="response-title">
              <h2 id="response-title">Response</h2>
              <div className="metrics">
                <span className="badge added">{execution.status} OK</span>
                <span className="muted">{execution.durationMs} ms simulated</span>
              </div>
              <pre>{JSON.stringify(execution.body, null, 2)}</pre>
              <button className="button" disabled={promote.isPending || run.isPending || baseline?.executionId === execution.id}
                onClick={() => promote.mutate(execution.id)}>
                {baseline?.executionId === execution.id ? 'Active baseline' : 'Save as baseline'}
              </button>
              <ErrorMessage error={promote.error} />
            </section>
            <Report execution={execution} />
          </div>
          <section className="panel history" aria-labelledby="history-title">
            <h2 id="history-title">Recent executions</h2>
            {history.data?.map((item) => (
              <button className="list-card" type="button" key={item.id} aria-pressed={execution.id === item.id}
                onClick={() => setSelectedId(item.id)}>
                <span><strong>{item.scenario === 'stable' ? 'Stable profile' : 'Changed profile'}</strong>
                  <small>{new Date(item.createdAt).toLocaleString()}</small></span>
                <span className="badge">{item.durationMs} ms</span>
              </button>
            ))}
          </section>
        </> : history.isSuccess && <p className="empty">Run the stable profile to capture your first response.</p>}
      </>}
    </>
  )
}

