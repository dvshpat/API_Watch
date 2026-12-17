import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, ArrowUpRight, FolderOpen, Plus, Radio } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { Link, useNavigate, useParams } from 'react-router'
import type { Endpoint, Project } from '@apiwatch/shared'
import { api } from './api'
import { parseRequest, requestDraft, RequestFields } from './request-editor'
import { ErrorMessage } from './workspace'

export function Projects() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const projects = useQuery({ queryKey: ['projects'], queryFn: () => api<Project[]>('/projects') })
  const form = useForm<{ name: string; description: string }>()
  const create = useMutation({
    mutationFn: (input: { name: string; description: string }) => api<Project>('/projects', input),
    onSuccess: (project) => {
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      void queryClient.invalidateQueries({ queryKey: ['projects'] })
      navigate('/projects/' + project.id)
    },
  })

  return (
    <>
      <header className="page-heading">
        <h1>Projects</h1>
        <p className="muted">Organize your endpoints and track changes across runs.</p>
      </header>
      <div className="split">
        <section aria-labelledby="project-list" className="panel">
          <h2 id="project-list">Your projects</h2>
          {projects.isPending && <p role="status">Loading projects…</p>}
          <ErrorMessage error={projects.error} />
          {projects.data?.length === 0 && <p className="empty"><FolderOpen aria-hidden="true" /> Create a project to start testing.</p>}
          {projects.data?.map((project) => (
            <Link className="list-card" key={project.id} to={'/projects/' + project.id}>
              <span><strong>{project.name}</strong>{project.description && <small>{project.description}</small>}</span>
              <ArrowUpRight size={17} aria-hidden="true" />
            </Link>
          ))}
        </section>
        <section className="panel" aria-labelledby="create-project">
          <h2 id="create-project">New project</h2>
          <form onSubmit={form.handleSubmit((input) => create.mutate(input))}>
            <label>Project name<input required maxLength={80} {...form.register('name')} /></label>
            <label>Description <small>(optional)</small><textarea rows={3} maxLength={500} {...form.register('description')} /></label>
            <ErrorMessage error={create.error} />
            <button className="button primary" disabled={create.isPending}><Plus size={16} aria-hidden="true" /> Create project</button>
          </form>
        </section>
      </div>
    </>
  )
}

export function ProjectDetail() {
  const { projectId } = useParams()
  const path = '/projects/' + projectId
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const project = useQuery({ queryKey: ['project', projectId], queryFn: () => api<Project>(path) })
  const endpoints = useQuery({ queryKey: ['endpoints', projectId], queryFn: () => api<Endpoint[]>(path + '/endpoints'), enabled: project.isSuccess })
  const form = useForm<{ name: string }>()
  const [configurable, setConfigurable] = useState(false)
  const [draft, setDraft] = useState(() => requestDraft())
  const create = useMutation({
    mutationFn: (input: { name: string }) => api<Endpoint>(path + '/endpoints', { ...input, request: configurable ? parseRequest(draft) : undefined }),
    onSuccess: (endpoint) => {
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      void queryClient.invalidateQueries({ queryKey: ['endpoints', projectId] })
      navigate(path + '/endpoints/' + endpoint.id)
    },
  })

  return (
    <>
      <Link className="back-link" to="/projects"><ArrowLeft size={16} aria-hidden="true" /> Projects</Link>
      {project.isPending && <p role="status">Loading project…</p>}
      <ErrorMessage error={project.error} />
      {project.data && <>
        <header className="page-heading">
          <h1>{project.data.name}</h1>
          {project.data.description && <p className="muted">{project.data.description}</p>}
        </header>
        <div className="split">
          <section className="panel" aria-labelledby="endpoints">
            <h2 id="endpoints">Endpoints</h2>
            {endpoints.isPending && <p role="status">Loading endpoints…</p>}
            <ErrorMessage error={endpoints.error} />
            {endpoints.data?.length === 0 && <p className="empty"><Radio aria-hidden="true" /> Add an endpoint to capture your first baseline.</p>}
            {endpoints.data?.map((endpoint) => (
              <Link className="list-card" key={endpoint.id} to={path + '/endpoints/' + endpoint.id}>
                <span><strong>{endpoint.name}</strong><small>{endpoint.request ? endpoint.request.method + ' · ' : 'Demo · '}{endpoint.baseline ? 'Baseline v' + endpoint.baseline.version : 'No baseline'}</small></span>
                <ArrowUpRight size={17} aria-hidden="true" />
              </Link>
            ))}
          </section>
          <section className="panel builder" aria-labelledby="new-endpoint">
            <h2 id="new-endpoint">New endpoint</h2>
            <form onSubmit={form.handleSubmit((input) => create.mutate(input))}>
              <label>Endpoint name<input required maxLength={80} {...form.register('name')} /></label>
              <label>Endpoint type<select value={configurable ? 'http' : 'demo'} onChange={(event) => {
                create.reset(); setConfigurable(event.target.value === 'http')
              }}>
                <option value="demo">Synthetic demo</option><option value="http">HTTP request</option>
              </select></label>
              {configurable && <RequestFields draft={draft} onChange={setDraft} />}
              <ErrorMessage error={create.error} />
              <button className="button primary" disabled={create.isPending}><Plus size={16} aria-hidden="true" /> Add endpoint</button>
            </form>
          </section>
        </div>
      </>}
    </>
  )
}
