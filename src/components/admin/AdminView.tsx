import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../../lib/supabase'
import { checkIsAdmin, loadRoutesAndStops, type AdminCheck } from '../../lib/adminApi'
import { draftFromRoute, emptyDraft, type RouteDraft } from '../../lib/adminRoutes'
import type { RouteRow, StopRow } from '../../types/transit'
import { AdminRouteEditor } from './AdminRouteEditor'

type Selection = { kind: 'route'; id: number } | { kind: 'new' } | null

function friendlyLoginError(message: string): string {
  if (/invalid login credentials/i.test(message)) return 'Correo o contraseña incorrectos.'
  if (/fetch|network/i.test(message)) return 'Sin conexión. Probá de nuevo.'
  return 'No se pudo iniciar sesión. Probá de nuevo.'
}

/**
 * Panel admin (`?admin=1`). Abrir la URL no da permisos: la cuenta tiene que
 * estar en public.admins y la RLS de Supabase decide qué se puede escribir.
 */
export function AdminView() {
  const [session, setSession] = useState<Session | null>(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [check, setCheck] = useState<AdminCheck | 'checking'>('checking')

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loginBusy, setLoginBusy] = useState(false)
  const [loginError, setLoginError] = useState<string | null>(null)

  const [routes, setRoutes] = useState<RouteRow[]>([])
  const [stops, setStops] = useState<StopRow[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)
  const [dataLoading, setDataLoading] = useState(false)

  const [selection, setSelection] = useState<Selection>(null)
  const [dirty, setDirty] = useState(false)
  const [blockedMsg, setBlockedMsg] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  // Sube después de cada guardado: el editor se vuelve a armar con los ids nuevos.
  const [version, setVersion] = useState(0)

  useEffect(() => {
    let mounted = true
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return
      setSession(data.session)
      setAuthLoading(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => setSession(next))
    return () => {
      mounted = false
      sub.subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (!session) {
      setCheck('checking')
      return
    }
    let cancelled = false
    setCheck('checking')
    checkIsAdmin()
      .then((result) => {
        if (!cancelled) setCheck(result)
      })
      .catch(() => {
        if (!cancelled) setCheck('error')
      })
    return () => {
      cancelled = true
    }
  }, [session])

  const reload = useCallback(async (): Promise<boolean> => {
    setDataLoading(true)
    setLoadError(null)
    const result = await loadRoutesAndStops()
    setDataLoading(false)
    if ('error' in result) {
      setLoadError(result.error)
      return false
    }
    setRoutes(result.routes)
    setStops(result.stops)
    return true
  }, [])

  useEffect(() => {
    if (check === 'admin') void reload()
  }, [check, reload])

  const saved: RouteDraft | null = useMemo(() => {
    if (selection?.kind !== 'route') return null
    const route = routes.find((r) => r.id === selection.id)
    return route ? draftFromRoute(route, stops) : null
  }, [selection, routes, stops])

  const otherPaths = useMemo(
    () =>
      routes
        .filter((r) => selection?.kind !== 'route' || r.id !== selection.id)
        .map((r) => r.path),
    [routes, selection]
  )

  const handleDirtyChange = useCallback((next: boolean) => setDirty(next), [])

  function select(next: Selection) {
    if (dirty) {
      setBlockedMsg(true)
      return
    }
    setBlockedMsg(false)
    setNotice(null)
    setSelection(next)
  }

  async function handleLogin(e: FormEvent) {
    e.preventDefault()
    setLoginBusy(true)
    setLoginError(null)
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    setLoginBusy(false)
    setPassword('')
    if (error) setLoginError(friendlyLoginError(error.message))
  }

  async function handleSignOut() {
    await supabase.auth.signOut()
    setSelection(null)
    setDirty(false)
    setRoutes([])
    setStops([])
  }

  if (authLoading) {
    return (
      <AdminShell>
        <p className="muted" role="status">Verificando sesión...</p>
      </AdminShell>
    )
  }

  if (!session) {
    return (
      <AdminShell>
        <section className="card stack admin-login">
          <h2 className="page-title">Panel admin</h2>
          <p className="muted">Ingresá con tu cuenta de administrador.</p>
          <form className="login__form" onSubmit={(e) => void handleLogin(e)}>
            <label className="field">
              Correo
              <input
                type="email"
                autoComplete="username"
                required
                maxLength={254}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <label className="field">
              Contraseña
              <input
                type="password"
                autoComplete="current-password"
                required
                maxLength={200}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            {loginError && (
              <p className="alert alert--error" role="alert">
                {loginError}
              </p>
            )}
            <button type="submit" className="btn btn--primary" disabled={loginBusy}>
              {loginBusy ? 'Ingresando...' : 'Ingresar'}
            </button>
          </form>
        </section>
      </AdminShell>
    )
  }

  if (check !== 'admin') {
    const message =
      check === 'checking'
        ? 'Revisando permisos...'
        : check === 'not-admin'
          ? 'Esta cuenta no es administradora. Pedile al dueño del proyecto que te agregue.'
          : check === 'missing-sql'
            ? 'Falta aplicar supabase/admin-panel.sql en Supabase.'
            : 'No pudimos revisar tus permisos. Probá de nuevo.'
    return (
      <AdminShell onSignOut={() => void handleSignOut()}>
        <section className="card stack">
          <p className={check === 'checking' ? 'muted' : 'alert alert--error'} role="status">
            {message}
          </p>
        </section>
      </AdminShell>
    )
  }

  return (
    <AdminShell onSignOut={() => void handleSignOut()}>
      <div className="admin-layout">
        <aside className="admin-sidebar stack" aria-label="Rutas">
          <div className="row-between">
            <h2 className="page-title">Rutas</h2>
            <button
              type="button"
              className="btn btn--primary admin-btn-sm"
              onClick={() => select({ kind: 'new' })}
            >
              + Nueva
            </button>
          </div>
          {blockedMsg && (
            <p className="alert alert--warn" role="alert">
              Tenés cambios sin guardar. Guardalos o descartalos antes de cambiar de ruta.
            </p>
          )}
          {notice && (
            <p className="alert alert--ok" role="status">
              {notice}
            </p>
          )}
          {loadError && (
            <div className="alert alert--error" role="alert">
              {loadError}
              <button type="button" className="btn btn--secondary admin-btn-sm" onClick={() => void reload()}>
                Reintentar
              </button>
            </div>
          )}
          {dataLoading && <p className="muted small" role="status">Cargando rutas...</p>}
          <ul className="admin-route-list">
            {routes.map((r) => {
              const count = stops.filter((s) => s.route_id === r.id).length
              const active = selection?.kind === 'route' && selection.id === r.id
              return (
                <li key={r.id}>
                  <button
                    type="button"
                    className={`admin-route-item ${active ? 'admin-route-item--active' : ''}`}
                    aria-current={active ? 'true' : undefined}
                    onClick={() => select({ kind: 'route', id: r.id })}
                  >
                    <strong>{r.name}</strong>
                    <span>
                      {r.direction} · {count} {count === 1 ? 'parada' : 'paradas'}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
          {!dataLoading && routes.length === 0 && !loadError && (
            <p className="muted small">No hay rutas todavía.</p>
          )}
        </aside>

        <div className="admin-main">
          {selection === null ? (
            <section className="card stack">
              <p className="muted">Elegí una ruta para editarla o creá una nueva.</p>
            </section>
          ) : (
            <AdminRouteEditor
              key={selection.kind === 'new' ? 'nueva' : `ruta-${selection.id}-${version}`}
              saved={saved}
              initial={saved ?? emptyDraft()}
              otherPaths={otherPaths}
              onDirtyChange={handleDirtyChange}
              onClose={() => select(null)}
              onSaved={async (id) => {
                const reloaded = await reload()
                setDirty(false)
                setBlockedMsg(false)
                setVersion((v) => v + 1)
                if (reloaded) {
                  setNotice('Ruta guardada.')
                  setSelection({ kind: 'route', id })
                } else {
                  // Sin la lista nueva no hay ids frescos: se cierra el editor para no duplicar paradas.
                  setNotice('Ruta guardada. Recargá la lista para seguir editándola.')
                  setSelection(null)
                }
              }}
              onDeleted={() => {
                setDirty(false)
                setBlockedMsg(false)
                setNotice('Ruta borrada.')
                setSelection(null)
                void reload()
              }}
            />
          )}
        </div>
      </div>
    </AdminShell>
  )
}

function AdminShell({
  children,
  onSignOut,
}: {
  children: ReactNode
  onSignOut?: () => void
}) {
  return (
    <div className="app-viewport">
      <div className="admin-shell">
        <header className="app-header">
          <div className="brand">
            <img src="/icons/icon.svg?v=3" alt="" width={44} height={44} />
            <div>
              <h1>¿Cuánto Falta?</h1>
              <p className="subtitle">PANEL ADMIN</p>
            </div>
          </div>
          {onSignOut && (
            <button type="button" className="back-link" onClick={onSignOut}>
              Cerrar sesión
            </button>
          )}
        </header>
        <main className="app-main">{children}</main>
      </div>
    </div>
  )
}

export default AdminView
