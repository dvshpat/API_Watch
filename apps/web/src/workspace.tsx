import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Activity, ArrowRight, FolderOpen, LayoutDashboard, LogOut } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { Link, NavLink, Navigate, Outlet, useNavigate } from 'react-router'
import { loginSchema, registerSchema, type User } from '@apiwatch/shared'
import { api, ApiError } from './api'

export function ErrorMessage({ error }: { error: Error | null }) {
  if (!error) return null
  return <p role="alert" className="error">{error.message}</p>
}

function Brand() {
  return <Link className="brand" to="/dashboard"><span><Activity size={19} aria-hidden="true" /></span>APIWatch</Link>
}

export function AuthPage({ mode }: { mode: 'register' | 'login' }) {
  const registering = mode === 'register'
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const form = useForm<{ displayName: string; email: string; password: string }>()
  const authenticate = useMutation({
    mutationFn: (input: unknown) => api<User>('/auth/' + mode, input),
    onSuccess: (user) => {
      queryClient.clear()
      queryClient.setQueryData(['session'], user)
      navigate('/dashboard', { replace: true })
    },
  })

  return (
    <div className="auth-layout">
      <header><Brand /></header>
      <main className="auth-card panel">
        <div className="eyebrow"><Activity size={16} aria-hidden="true" /> API regression testing</div>
        <h1>{registering ? 'Create your account' : 'Sign in to APIWatch'}</h1>
        <p className="muted">Capture a baseline and see what changed in your API.</p>
        <form onSubmit={form.handleSubmit((values) => {
          const result = (registering ? registerSchema : loginSchema).safeParse(values)
          if (!result.success) {
            for (const issue of result.error.issues) {
              form.setError(issue.path[0] as keyof typeof values, { message: issue.message })
            }
            return
          }
          authenticate.mutate(result.data)
        })}>
          {registering && <label>Display name<input autoComplete="name" required maxLength={80} {...form.register('displayName')} />
            <span className="field-error">{form.formState.errors.displayName?.message}</span></label>}
          <label>Email<input type="email" autoComplete="email" required maxLength={254} {...form.register('email')} />
            <span className="field-error">{form.formState.errors.email?.message}</span></label>
          <label>Password<input type="password" autoComplete={registering ? 'new-password' : 'current-password'} required minLength={registering ? 12 : undefined} maxLength={128} {...form.register('password')} />
            {registering && <small>At least 12 characters</small>}
            <span className="field-error">{form.formState.errors.password?.message}</span></label>
          <ErrorMessage error={authenticate.error} />
          <button className="button primary" disabled={authenticate.isPending}>
            {authenticate.isPending ? 'Please wait…' : registering ? 'Create account' : 'Sign in'} <ArrowRight size={16} aria-hidden="true" />
          </button>
        </form>
        <p className="auth-switch">{registering ? 'Already have an account?' : 'New to APIWatch?'}{' '}
          <Link to={registering ? '/login' : '/register'}>{registering ? 'Sign in' : 'Create an account'}</Link>
        </p>
      </main>
    </div>
  )
}

export function WorkspaceLayout() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const session = useQuery({ queryKey: ['session'], queryFn: () => api<User>('/auth/me') })
  const signOut = useMutation({
    mutationFn: () => api<void>('/auth/logout', {}),
    onSuccess: () => {
      queryClient.clear()
      navigate('/login', { replace: true })
    },
  })
  if (session.isPending) return <main className="standalone" role="status">Checking session…</main>
  if (session.error instanceof ApiError && session.error.status === 401) return <Navigate to="/login" replace />
  if (!session.data) return (
    <main className="standalone">
      <ErrorMessage error={session.error} />
      <button className="button" onClick={() => void session.refetch()}>Retry</button>
    </main>
  )
  return (
    <div className="workspace">
      <aside className="sidebar">
        <Brand />
        <nav aria-label="Workspace">
          <NavLink to="/dashboard"><LayoutDashboard size={18} aria-hidden="true" /> Dashboard</NavLink>
          <NavLink to="/projects"><FolderOpen size={18} aria-hidden="true" /> Projects</NavLink>
        </nav>
        <div className="account">
          <p>{session.data.displayName}</p>
          <button className="button sign-out" disabled={signOut.isPending} onClick={() => signOut.mutate()}>
            <LogOut size={16} aria-hidden="true" /> Sign out
          </button>
          <ErrorMessage error={signOut.error} />
        </div>
      </aside>
      <main className="content"><Outlet /></main>
    </div>
  )
}
