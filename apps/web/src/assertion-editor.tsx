import { useState, type FormEvent } from 'react'
import { useMutation } from '@tanstack/react-query'
import { assertionSchema, jsonTypes, type Assertion, type Endpoint, type Execution } from '@apiwatch/shared'
import { api } from './api'
import { ErrorMessage } from './workspace'

const options = {
  STATUS_EQUALS: 'Status equals',
  STATUS_IN_RANGE: 'Status in range',
  LATENCY_BELOW: 'Latency below',
  HEADER_EXISTS: 'Header exists',
  HEADER_EQUALS: 'Header equals',
  FIELD_EXISTS: 'JSON field exists',
  FIELD_TYPE: 'JSON field type',
  VALUE_EQUALS: 'JSON value equals',
  ARRAY_LENGTH: 'Array length',
  TEXT_CONTAINS: 'Response contains text',
} satisfies Record<Assertion['type'], string>

const types = Object.keys(options) as Assertion['type'][]

function buildAssertion(type: Assertion['type'], form: FormData) {
  const text = (name: string) => String(form.get(name) ?? '')
  const number = (name: string) => Number(form.get(name))
  const label = text('label').trim() || options[type]
  let expected: unknown = text('expected')
  if (type === 'VALUE_EQUALS') {
    try {
      expected = JSON.parse(text('expected'))
    } catch {
      throw new Error('Enter a valid expected JSON value. Use quotes around strings.')
    }
  } else if (type === 'STATUS_EQUALS' || type === 'ARRAY_LENGTH') {
    expected = number('expected')
  }
  const result = assertionSchema.safeParse({
    type, label, expected, path: text('path'), name: text('name'), operator: text('operator'),
    min: number('min'), max: number('max'), expectedMs: number('expectedMs'),
  })
  if (!result.success) throw new Error(result.error.issues[0].message)
  return result.data
}

function AssertionFields({ type, existing }: { type: Assertion['type']; existing?: Assertion }) {
  const expected = existing && 'expected' in existing ? existing.expected : undefined
  const path = existing && 'path' in existing ? existing.path : ''
  return <>
    {type.startsWith('HEADER_') && <label>Response header<input name="name" required placeholder="content-type"
      defaultValue={existing && 'name' in existing ? existing.name : ''} /></label>}
    {(['FIELD_EXISTS', 'FIELD_TYPE', 'VALUE_EQUALS', 'ARRAY_LENGTH'] as Assertion['type'][]).includes(type) &&
      <label>JSON path<input name="path" required maxLength={250} defaultValue={path} placeholder="$.user.id" /></label>}
    {type === 'STATUS_EQUALS' && <label>Expected status<input name="expected" type="number" min={100} max={599} required defaultValue={Number(expected ?? 200)} /></label>}
    {type === 'STATUS_IN_RANGE' && <div className="request-options">
      <label>Minimum status<input name="min" type="number" min={100} max={599} required defaultValue={existing?.type === type ? existing.min : 200} /></label>
      <label>Maximum status<input name="max" type="number" min={100} max={599} required defaultValue={existing?.type === type ? existing.max : 299} /></label>
    </div>}
    {type === 'LATENCY_BELOW' && <label>Maximum latency (ms)<input name="expectedMs" type="number" min={1} max={30000} required
      defaultValue={existing?.type === type ? existing.expectedMs : 1000} /></label>}
    {type === 'FIELD_TYPE' && <label>Expected JSON type<select name="expected" defaultValue={String(expected ?? 'string')}>
      {jsonTypes.map((value) => <option key={value}>{value}</option>)}
    </select></label>}
    {type === 'ARRAY_LENGTH' && <div className="request-options">
      <label>Length comparison<select name="operator" defaultValue={existing?.type === type ? existing.operator : 'gte'}>
        <option value="eq">Equals</option><option value="gte">At least</option><option value="lte">At most</option>
      </select></label>
      <label>Expected length<input name="expected" type="number" min={0} max={50000} required defaultValue={Number(expected ?? 1)} /></label>
    </div>}
    {type === 'VALUE_EQUALS' && <label>Expected JSON value<input name="expected" required
      defaultValue={expected === undefined ? '' : JSON.stringify(expected)} placeholder={'"member"'} /></label>}
    {type === 'HEADER_EQUALS' && <label>Expected header value<input name="expected" maxLength={512} defaultValue={String(expected ?? '')} /></label>}
    {type === 'TEXT_CONTAINS' && <label>Expected text<input name="expected" required maxLength={512} defaultValue={String(expected ?? '')} /></label>}
  </>
}

function describe(rule: Assertion) {
  switch (rule.type) {
    case 'STATUS_EQUALS': return String(rule.expected)
    case 'STATUS_IN_RANGE': return rule.min + '–' + rule.max
    case 'LATENCY_BELOW': return rule.expectedMs + ' ms'
    case 'HEADER_EXISTS': return rule.name
    case 'HEADER_EQUALS': return rule.name + ' = ' + rule.expected
    case 'FIELD_EXISTS': return rule.path
    case 'FIELD_TYPE': return rule.path + ' is ' + rule.expected
    case 'VALUE_EQUALS': return rule.path + ' = ' + JSON.stringify(rule.expected)
    case 'ARRAY_LENGTH': return rule.path + ' length ' + { eq: '=', gte: '≥', lte: '≤' }[rule.operator] + ' ' + rule.expected
    case 'TEXT_CONTAINS': return rule.expected
  }
}

export function AssertionEditor({ endpoint, onSaved }: { endpoint: Endpoint; onSaved: (endpoint: Endpoint) => void }) {
  const [editing, setEditing] = useState<number>()
  const [type, setType] = useState<Assertion['type']>('STATUS_EQUALS')
  const [revision, setRevision] = useState(0)
  const [formError, setFormError] = useState<Error | null>(null)
  const existing = editing === undefined ? undefined : endpoint.assertions[editing]
  const save = useMutation({
    mutationFn: (rules: Assertion[]) => api<Endpoint>('/endpoints/' + endpoint.id + '/assertions', { assertions: rules }, 'PUT'),
    onSuccess: (updated) => {
      onSaved(updated)
      setEditing(undefined)
      setType('STATUS_EQUALS')
      setRevision((current) => current + 1)
    },
  })

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError(null)
    try {
      const rule = buildAssertion(type, new FormData(event.currentTarget))
      const rules = [...endpoint.assertions]
      if (editing === undefined) rules.push(rule)
      else rules[editing] = rule
      save.mutate(rules)
    } catch (error) {
      setFormError(error as Error)
    }
  }

  return <section className="panel editor" aria-labelledby="assertions-title">
    <h2 id="assertions-title">Assertions</h2>
    {endpoint.assertions.length === 0 && <p className="muted">Add checks to evaluate status, latency, headers, or the response body on each run.</p>}
    <ul className="assertion-list">
      {endpoint.assertions.map((rule, index) => <li key={index}>
        <div><strong>{rule.label}</strong><small>{options[rule.type]} · {describe(rule)}</small></div>
        <button type="button" className="button" disabled={save.isPending} aria-label={'Edit ' + rule.label}
          onClick={() => { setEditing(index); setType(rule.type); setFormError(null); save.reset() }}>Edit</button>
        <button type="button" className="button" disabled={save.isPending} aria-label={'Remove ' + rule.label}
          onClick={() => { setFormError(null); save.mutate(endpoint.assertions.filter((_, position) => position !== index)) }}>Remove</button>
      </li>)}
    </ul>
    {(endpoint.assertions.length < 25 || editing !== undefined) && <form key={revision + ':' + editing} onSubmit={submit}>
      <div className="request-options">
        <label>Assertion type<select value={type} onChange={(event) => setType(event.target.value as Assertion['type'])}>
          {types.map((value) => <option key={value} value={value}>{options[value]}</option>)}
        </select></label>
        <label>Assertion name <small>(optional)</small><input name="label" maxLength={100} defaultValue={existing?.label} /></label>
      </div>
      <AssertionFields key={type} type={type} existing={existing?.type === type ? existing : undefined} />
      <div className="button-row">
        <button className="button" disabled={save.isPending}>{editing === undefined ? 'Add assertion' : 'Save assertion'}</button>
        {editing !== undefined && <button className="button" type="button" onClick={() => {
          setEditing(undefined); setType('STATUS_EQUALS'); setFormError(null); save.reset()
        }}>Cancel</button>}
      </div>
    </form>}
    <ErrorMessage error={formError || save.error} />
  </section>
}

export function AssertionResults({ execution }: { execution: Execution }) {
  const results = execution.assertionResults
  if (!results.length) return null
  const failed = results.filter((result) => !result.passed).length
  return <section className="panel editor" aria-labelledby="checks-title">
    <h2 id="checks-title">Assertion results</h2>
    <p className={failed ? 'regression' : 'muted'}>{results.length - failed} passed · {failed} failed</p>
    <ul className="assertion-list">
      {results.map((result, index) => <li key={index}>
        <div><strong>{result.label}</strong><small>{result.message}</small></div>
        <span className={'badge ' + (result.passed ? 'added' : 'removed')}>{result.passed ? 'Passed' : 'Failed'}</span>
      </li>)}
    </ul>
  </section>
}
