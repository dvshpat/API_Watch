import { useMutation, useQuery } from '@tanstack/react-query'
import type { BaselineVersion, Endpoint } from '@apiwatch/shared'
import { api } from './api'
import { ErrorMessage } from './workspace'

export function Baselines({ endpoint, onSaved, onView }: {
  endpoint: Endpoint
  onSaved: (endpoint: Endpoint) => void
  onView: (id: string) => void
}) {
  const path = '/endpoints/' + endpoint.id + '/baselines'
  const versions = useQuery({
    queryKey: ['baselines', endpoint.id],
    queryFn: () => api<BaselineVersion[]>(path),
    enabled: Boolean(endpoint.baseline),
  })
  const activate = useMutation({
    mutationFn: (version: number) => api<Endpoint>(path + '/' + version + '/activate', {}),
    onSuccess: onSaved,
  })

  return <section className="panel editor" aria-labelledby="baseline-title">
    <h2 id="baseline-title">Baseline versions</h2>
    {!endpoint.baseline && <p className="muted">Save a successful execution to create your first baseline.</p>}
    {endpoint.baseline && versions.isPending && <p role="status">Loading versions…</p>}
    <ErrorMessage error={versions.error ?? activate.error} />
    <ul className="assertion-list baseline-versions">
      {versions.data?.map((entry) => {
        const active = endpoint.baseline?.version === entry.version
        return <li key={entry.version}>
          <div><strong>Version {entry.version}</strong>
            <small>{entry.capturedAt ? 'Run captured ' + new Date(entry.capturedAt).toLocaleString() : 'Execution unavailable'}</small>
          </div>
          {active && <span className="badge added">Active</span>}
          <button type="button" className="button" disabled={!entry.capturedAt}
            aria-label={'View baseline version ' + entry.version} onClick={() => onView(entry.executionId)}>View run</button>
          {!active && <button type="button" className="button" disabled={activate.isPending || !entry.capturedAt}
            aria-label={'Activate baseline version ' + entry.version} onClick={() => activate.mutate(entry.version)}>Activate</button>}
        </li>
      })}
    </ul>
  </section>
}
