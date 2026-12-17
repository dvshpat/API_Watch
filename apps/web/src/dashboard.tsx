import { useQuery } from '@tanstack/react-query'
import { ArrowUpRight, FolderOpen, Radio } from 'lucide-react'
import { Link } from 'react-router'
import type { DashboardSummary, RecentRegression } from '@apiwatch/shared'
import { api } from './api'
import { ErrorMessage } from './workspace'

function regressionSignals(item: RecentRegression) {
  const signals: string[] = []
  if (item.failureCode) signals.push('Request failed')
  if (item.statusChanged) signals.push('HTTP status changed')
  if (item.latencyRegression) signals.push('Latency regression')
  if (item.jsonChanges) {
    signals.push(item.jsonChanges + (item.changesTruncated ? '+' : '') + (item.jsonChanges === 1 ? ' JSON change' : ' JSON changes'))
  }
  if (item.failedAssertions) {
    signals.push(item.failedAssertions + (item.failedAssertions === 1 ? ' failed assertion' : ' failed assertions'))
  }
  return signals
}

export function Dashboard() {
  const summary = useQuery({ queryKey: ['dashboard'], queryFn: () => api<DashboardSummary>('/dashboard') })

  return <>
    <header className="page-heading dashboard-heading">
      <h1>Dashboard</h1>
      <Link className="button primary" to="/projects">Manage projects <ArrowUpRight size={16} aria-hidden="true" /></Link>
    </header>
    {summary.isPending && <p role="status">Loading dashboard…</p>}
    <ErrorMessage error={summary.error} />
    {summary.isError && <button className="button" onClick={() => void summary.refetch()}>Retry</button>}
    {summary.data && <>
      <dl className="dashboard-counts" aria-label="Workspace totals">
        <div className="panel">
          <dt><FolderOpen size={18} aria-hidden="true" /> Projects</dt>
          <dd>{summary.data.projectCount.toLocaleString()}</dd>
        </div>
        <div className="panel">
          <dt><Radio size={18} aria-hidden="true" /> Endpoints</dt>
          <dd>{summary.data.endpointCount.toLocaleString()}</dd>
        </div>
      </dl>
      <section className="panel" aria-labelledby="recent-regressions">
        <h2 id="recent-regressions">Recent regressions</h2>
        {summary.data.recentRegressions.length === 0 && (
          <p className="empty">{summary.data.endpointCount === 0
            ? 'Add an endpoint and run it to start tracking regressions.'
            : 'No regressions recorded yet.'}</p>
        )}
        <ul className="regression-list">
          {summary.data.recentRegressions.map((item) => (
            <li key={item.executionId}>
              <Link className="regression-row" to={'/reports/' + item.executionId}>
                <div>
                  <strong>{item.endpointName}</strong>
                  <small>{item.projectName}</small>
                  <ul className="regression-signals">
                    {regressionSignals(item).map((signal) => <li key={signal} className="badge removed">{signal}</li>)}
                  </ul>
                </div>
                <div className="regression-link">
                  <time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString()}</time>
                  <span>View report <ArrowUpRight size={15} aria-hidden="true" /></span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>}
  </>
}
