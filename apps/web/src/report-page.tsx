import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, ArrowUpRight } from 'lucide-react'
import { Link, useParams } from 'react-router'
import type { ExecutionReport } from '@apiwatch/shared'
import { api } from './api'
import { AssertionResults } from './assertion-editor'
import { Report } from './report'
import { ErrorMessage } from './workspace'

export function ReportPage() {
  const { executionId } = useParams()
  const report = useQuery({
    queryKey: ['report', executionId],
    queryFn: () => api<ExecutionReport>('/reports/' + executionId),
  })

  return <>
    <Link className="back-link" to="/dashboard"><ArrowLeft size={16} aria-hidden="true" /> Dashboard</Link>
    {report.isPending && <p role="status">Loading report…</p>}
    <ErrorMessage error={report.error} />
    {report.data && <ReportContent report={report.data} />}
  </>
}

function ReportContent({ report }: { report: ExecutionReport }) {
  const { project, endpoint, execution } = report
  return <>
    <header className="page-heading report-heading">
      <div>
        <h1>{endpoint.name}</h1>
        <p className="muted">{project.name} · <time dateTime={execution.createdAt}>{new Date(execution.createdAt).toLocaleString()}</time></p>
      </div>
      <Link className="button" to={'/projects/' + project.id + '/endpoints/' + endpoint.id}>
        Open endpoint <ArrowUpRight size={16} aria-hidden="true" />
      </Link>
    </header>
    <div className="split result-grid">
      <Report execution={execution} />
      {execution.failure === null && <section className="panel" aria-labelledby="saved-response-title">
        <h2 id="saved-response-title">Saved response</h2>
        <div className="metrics">
          {execution.status !== null && <span className="badge">HTTP {execution.status}</span>}
          <span>{execution.durationMs} ms{execution.scenario === 'http' ? '' : ' simulated'}</span>
        </div>
        <pre>{JSON.stringify(execution.body, null, 2)}</pre>
      </section>}
    </div>
    <AssertionResults execution={execution} />
  </>
}
