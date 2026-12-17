import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Play } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { comparisonSettingsSchema, type Endpoint, type Execution, type ExecutionSummary, type Scenario } from '@apiwatch/shared'
import { api } from './api'
import { AssertionEditor, AssertionResults } from './assertion-editor'
import { Baselines } from './baselines'
import { Report } from './report'
import { RequestEditor } from './request-editor'
import { ErrorMessage } from './workspace'

export function EndpointPage() {
  const { projectId, endpointId } = useParams()
  return <EndpointWorkspace key={endpointId} projectId={projectId!} endpointId={endpointId!} />
}

function EndpointWorkspace({ projectId, endpointId }: { projectId: string; endpointId: string }) {
  const path = '/endpoints/' + endpointId
  const queryClient = useQueryClient()
  const [scenario, setScenario] = useState<Scenario>('stable')
  const [selectedId, setSelectedId] = useState<string>()
  const [pathDraft, setPathDraft] = useState<string>()
  const endpointKey = ['endpoint', endpointId]
  const historyKey = ['executions', endpointId]
  const endpoint = useQuery({ queryKey: endpointKey, queryFn: () => api<Endpoint>(path) })
  const history = useQuery({ queryKey: historyKey, queryFn: () => api<ExecutionSummary[]>(path + '/executions'), enabled: endpoint.isSuccess })
  const runId = selectedId ?? history.data?.[0]?.id
  const detail = useQuery({ queryKey: ['execution', runId], queryFn: () => api<Execution>(path + '/executions/' + runId), enabled: Boolean(runId) })
  const run = useMutation({
    mutationFn: (mode: Scenario) => api<Execution>(path + '/run', { scenario: mode }),
    onSuccess: (execution) => {
      const { body, assertionResults, comparison, ...summary } = execution
      queryClient.setQueryData(['execution', execution.id], execution)
      queryClient.setQueryData<ExecutionSummary[]>(historyKey, (records) =>
        [summary, ...(records ?? []).filter((item) => item.id !== execution.id)].slice(0, 30))
      setSelectedId(execution.id)
      void queryClient.invalidateQueries({ queryKey: historyKey })
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
    },
  })
  const promote = useMutation({
    mutationFn: (id: string) => api<Endpoint>(path + '/executions/' + id + '/baseline', {}),
    onSuccess: (updated) => {
      queryClient.setQueryData(endpointKey, updated)
      void queryClient.invalidateQueries({ queryKey: ['endpoints', projectId] })
      void queryClient.invalidateQueries({ queryKey: ['baselines', endpointId] })
    },
  })
  const execution = detail.data
  const request = endpoint.data?.request
  const updateEndpoint = (updated: Endpoint) => {
    queryClient.setQueryData(endpointKey, updated)
    void queryClient.invalidateQueries({ queryKey: ['endpoints', projectId] })
  }
  const baseline = endpoint.data?.baseline
  const ignoredPaths = pathDraft ?? endpoint.data?.ignoredPaths.join('\n') ?? ''
  const saveSettings = useMutation({
    mutationFn: async () => {
      const parsed = comparisonSettingsSchema.safeParse({ ignoredPaths: ignoredPaths.split('\n').map((line) => line.trim()).filter(Boolean) })
      if (!parsed.success) throw new Error(parsed.error.issues[0].message)
      return api<Endpoint>(path + '/comparison-settings', parsed.data, 'PUT')
    },
    onSuccess: (updated) => {
      updateEndpoint(updated)
      setPathDraft(undefined)
    },
  })

  function addIgnoredPath(path: string) {
    if (saveSettings.isPending) return
    const paths = ignoredPaths.split('\n').map((line) => line.trim()).filter(Boolean)
    setPathDraft([...new Set([...paths, path])].join('\n'))
    saveSettings.reset()
    document.getElementById('ignored-paths')?.focus()
  }

  return (
    <>
      <Link className="back-link" to={'/projects/' + projectId}><ArrowLeft size={16} aria-hidden="true" /> Back to project</Link>
      {endpoint.isPending && <p role="status">Loading endpoint…</p>}
      <ErrorMessage error={endpoint.error} />
      {endpoint.data && <>
        <header className="page-heading">
          <div className="eyebrow">{request ? request.method + ' request' : 'Synthetic endpoint'}</div>
          <h1>{endpoint.data.name}</h1>
          <p className="muted">{request?.url ?? 'Run a sample response, save a baseline, then compare a changed response.'}</p>
        </header>
        <section className="panel runner" aria-label="Run endpoint">
          <form onSubmit={(event) => { event.preventDefault(); run.mutate(scenario) }}>
            {!request && <label>Response scenario<select value={scenario} onChange={(event) => setScenario(event.target.value as Scenario)}>
              <option value="stable">Stable profile</option>
              <option value="changed">Changed profile</option>
            </select></label>}
            <button className="button primary" disabled={run.isPending || promote.isPending}>
              <Play size={15} aria-hidden="true" /> {run.isPending ? 'Running…' : request ? 'Run request' : 'Run sample'}
            </button>
          </form>
          <span className="badge" role="status">{baseline ? 'Active baseline v' + baseline.version : 'No baseline'}</span>
          <ErrorMessage error={run.error} />
        </section>
        {request && <RequestEditor endpoint={{ ...endpoint.data, request }} onSaved={updateEndpoint} />}
        <AssertionEditor endpoint={endpoint.data} onSaved={updateEndpoint} />
        {history.isPending && <p role="status">Loading runs…</p>}
        <ErrorMessage error={history.error} />
        {runId && detail.isPending && <p role="status">Loading execution…</p>}
        <ErrorMessage error={detail.error} />
        {execution ? <>
          <div className="split result-grid">
            <section className="panel" aria-labelledby="response-title">
              <h2 id="response-title">Response</h2>
              <div className="metrics">
                {execution.status !== null && <span className={'badge ' + (execution.status < 400 ? 'added' : 'removed')}>HTTP {execution.status}</span>}
                <span className="muted">{execution.durationMs} ms{execution.scenario === 'http' ? '' : ' simulated'}</span>
                {execution.responseBytes !== null && <span className="muted">{execution.responseBytes.toLocaleString()} bytes</span>}
              </div>
              {execution.failure ? <p className="error" role="alert">{execution.failure.message}</p> : <pre>{JSON.stringify(execution.body, null, 2)}</pre>}
              {!execution.failure && <button className="button" disabled={promote.isPending || run.isPending || baseline?.executionId === execution.id || execution.status === null || execution.status < 200 || execution.status >= 300 || execution.assertionResults.some((item) => !item.passed)}
                onClick={() => promote.mutate(execution.id)}>
                {baseline?.executionId === execution.id ? 'Active baseline' : 'Save as baseline'}
              </button>}
              <ErrorMessage error={promote.error} />
            </section>
            {!execution.failure && <Report execution={execution} onIgnore={addIgnoredPath} />}
          </div>
          <AssertionResults execution={execution} />
          <section className="panel history" aria-labelledby="history-title">
            <h2 id="history-title">Recent executions</h2>
            {history.data?.map((item) => (
              <button className="list-card" type="button" key={item.id} aria-pressed={execution.id === item.id}
                onClick={() => setSelectedId(item.id)}>
                <span><strong>{item.scenario === 'http' ? 'HTTP request' : item.scenario === 'stable' ? 'Stable profile' : 'Changed profile'}</strong>
                  <small>{new Date(item.createdAt).toLocaleString()}</small></span>
                <span className="badge">{item.failure ? 'Failed' : item.durationMs + ' ms'}</span>
              </button>
            ))}
          </section>
        </> : history.isSuccess && !runId && <p className="empty">{request ? 'Run the endpoint to capture your first response.' : 'Run the stable profile to capture your first response.'}</p>}
        <div className="comparison-controls">
          <section className="panel editor" aria-labelledby="comparison-title">
            <h2 id="comparison-title">Comparison settings</h2>
            <form onSubmit={(event) => { event.preventDefault(); saveSettings.mutate() }}>
              <label htmlFor="ignored-paths">Ignored JSON paths</label>
              <textarea id="ignored-paths" className="code-input" rows={3} maxLength={21000} value={ignoredPaths}
                disabled={saveSettings.isPending} aria-describedby="ignored-path-hint"
                onChange={(event) => { setPathDraft(event.target.value); saveSettings.reset() }} />
              <small id="ignored-path-hint">Enter one path per line, such as <code>$.requestId</code> or <code>$.items[*].updatedAt</code>. Saved changes apply to future comparisons.</small>
              <button className="button" disabled={saveSettings.isPending}>Save comparison settings</button>
              {saveSettings.isSuccess && <p className="muted" role="status">Comparison settings saved.</p>}
              <ErrorMessage error={saveSettings.error} />
            </form>
          </section>
          <Baselines endpoint={endpoint.data} onSaved={updateEndpoint} onView={setSelectedId} />
        </div>
      </>}
    </>
  )
}
