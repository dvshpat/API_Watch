import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Plus, Trash2 } from 'lucide-react'
import { httpRequestSchema, isSensitiveHeader, methods, type Endpoint, type HttpRequest, type HttpRequestInput } from '@apiwatch/shared'
import { api } from './api'
import { ErrorMessage } from './workspace'

type HeaderDraft = { id: string; name: string; value: string; secret: boolean; saved: boolean }
type RequestDraft = {
  url: string
  method: HttpRequestInput['method']
  timeoutMs: number
  followRedirects: boolean
  body: string
  headers: HeaderDraft[]
}

export function requestDraft(request?: HttpRequest): RequestDraft {
  return {
    url: request?.url ?? '',
    method: request?.method ?? 'GET',
    timeoutMs: request?.timeoutMs ?? 5000,
    followRedirects: request?.followRedirects ?? false,
    body: request?.body === undefined ? '' : JSON.stringify(request.body, null, 2),
    headers: request?.headers.map((header) => ({
      ...header, id: crypto.randomUUID(), value: header.value ?? '', saved: header.secret,
    })) ?? [],
  }
}

export function parseRequest(draft: RequestDraft): HttpRequestInput {
  let body: unknown
  if (draft.method !== 'GET' && draft.body.trim()) {
    try {
      body = JSON.parse(draft.body)
    } catch {
      throw new Error('Enter a valid JSON request body.')
    }
  }
  const parsed = httpRequestSchema.safeParse({
    ...draft,
    body,
    headers: draft.headers.map(({ name, value, secret }) => ({
      name, secret, value: (secret || isSensitiveHeader(name)) && !value ? undefined : value,
    })),
  })
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    const field = issue.path.join('.')
    throw new Error(field ? field + ': ' + issue.message : issue.message)
  }
  return parsed.data
}

export function RequestFields({ draft, onChange }: { draft: RequestDraft; onChange: (draft: RequestDraft) => void }) {
  function changeHeader(id: string, patch: Partial<HeaderDraft>) {
    onChange({ ...draft, headers: draft.headers.map((header) => header.id === id ? { ...header, ...patch } : header) })
  }

  return <>
    <div className="request-line">
      <label>Method<select value={draft.method} onChange={(event) => onChange({ ...draft, method: event.target.value as RequestDraft['method'] })}>
        {methods.map((method) => <option key={method}>{method}</option>)}
      </select></label>
      <label>URL<input type="url" placeholder="https://api.example.com/profile" required maxLength={2048}
        value={draft.url} onChange={(event) => onChange({ ...draft, url: event.target.value })} /></label>
    </div>
    <div className="request-options">
      <label>Timeout (ms)<input type="number" min={100} max={30000} required value={Number.isNaN(draft.timeoutMs) ? '' : draft.timeoutMs}
        onChange={(event) => onChange({ ...draft, timeoutMs: event.target.valueAsNumber })} /></label>
      <label className="checkbox"><input type="checkbox" checked={draft.followRedirects}
        onChange={(event) => onChange({ ...draft, followRedirects: event.target.checked })} /> Follow same-origin redirects</label>
    </div>
    <fieldset className="form-group">
      <legend>Request headers</legend>
      {draft.headers.map((header, index) => {
        const sensitive = isSensitiveHeader(header.name)
        const secret = sensitive || header.secret
        return <div className="header-row" key={header.id}>
          <label>Header name<input aria-label={'Header name ' + (index + 1)} required maxLength={128} placeholder="Authorization" value={header.name}
            onChange={(event) => changeHeader(header.id, { name: event.target.value, secret: header.secret || isSensitiveHeader(event.target.value) })} /></label>
          <label>Header value<input aria-label={'Header value ' + (index + 1)} type={secret ? 'password' : 'text'}
            placeholder={header.saved ? 'Leave blank to keep saved value' : undefined} required={secret && !header.saved}
            maxLength={8192} value={header.value} autoComplete="off"
            onChange={(event) => changeHeader(header.id, { value: event.target.value })} /></label>
          <label className="checkbox"><input type="checkbox" checked={secret} disabled={sensitive || header.saved}
            onChange={(event) => changeHeader(header.id, { secret: event.target.checked })} /> Secret</label>
          <button className="button" type="button" aria-label={'Remove header ' + (index + 1)}
            onClick={() => onChange({ ...draft, headers: draft.headers.filter((item) => item.id !== header.id) })}><Trash2 size={15} aria-hidden="true" /></button>
        </div>
      })}
      <button type="button" className="button" disabled={draft.headers.length >= 50}
        onClick={() => onChange({ ...draft, headers: [...draft.headers, { id: crypto.randomUUID(), name: '', value: '', secret: false, saved: false }] })}>
        <Plus size={15} aria-hidden="true" /> Add header
      </button>
    </fieldset>
    {draft.method !== 'GET' && <label>JSON body<textarea className="code-input" rows={5} maxLength={262144}
      value={draft.body} onChange={(event) => onChange({ ...draft, body: event.target.value })} /></label>}
  </>
}

export function RequestEditor({ endpoint, onSaved }: { endpoint: Endpoint & { request: HttpRequest }; onSaved: (endpoint: Endpoint) => void }) {
  const [draft, setDraft] = useState(() => requestDraft(endpoint.request))
  const save = useMutation({
    mutationFn: () => api<Endpoint>('/endpoints/' + endpoint.id, parseRequest(draft), 'PATCH'),
    onSuccess: (updated) => {
      setDraft(requestDraft(updated.request ?? undefined))
      onSaved(updated)
    },
  })
  return <section className="panel editor" aria-labelledby="request-title">
    <h2 id="request-title">Request configuration</h2>
    <p className="muted">Runs use the saved configuration. The server administrator approves target origins.</p>
    <form onSubmit={(event) => { event.preventDefault(); save.mutate() }}>
      <RequestFields draft={draft} onChange={(changed) => { save.reset(); setDraft(changed) }} />
      <ErrorMessage error={save.error} />
      <button className="button" disabled={save.isPending}>Save request</button>
      {save.isSuccess && <p className="muted" role="status">Request configuration saved.</p>}
    </form>
  </section>
}
