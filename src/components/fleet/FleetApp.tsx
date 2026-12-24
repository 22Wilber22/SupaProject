import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import type { FleetCompany } from '../../lib/fleet'
import { fetchMyCompanies } from '../../lib/fleetApi'
import { isFleetPlanEnabled } from '../../lib/fleetPlan'
import { supabase } from '../../lib/supabase'
import { FleetDashboard } from './FleetDashboard'
import { FleetLogin } from './FleetLogin'
import { FleetPlanPanel } from './FleetPlanPanel'
import './fleet.css'

type CompaniesState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; companies: FleetCompany[] }

/**
 * Panel de flota para dueños de empresas de buses, en /flota.
 * La app solo decide qué pantalla mostrar: quién ve qué lo decide el RLS de Supabase.
 */
export function FleetApp() {
  const [session, setSession] = useState<Session | null>(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [companies, setCompanies] = useState<CompaniesState>({ status: 'loading' })
  const [companyId, setCompanyId] = useState<number | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let mounted = true
    void supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return
      setSession(data.session)
      setAuthLoading(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next)
      setAuthLoading(false)
    })
    return () => {
      mounted = false
      sub.subscription.unsubscribe()
    }
  }, [])

  const userId = session?.user.id ?? null

  useEffect(() => {
    setCompanies({ status: 'loading' })
    setCompanyId(null)
    if (!userId) return
    let cancelled = false
    fetchMyCompanies()
      .then((list) => {
        if (cancelled) return
        setCompanies({ status: 'ready', companies: list })
        setCompanyId(list[0]?.id ?? null)
      })
      .catch(() => {
        if (!cancelled) setCompanies({ status: 'error' })
      })
    return () => {
      cancelled = true
    }
  }, [userId, attempt])

  const company =
    companies.status === 'ready' ? companies.companies.find((c) => c.id === companyId) ?? null : null

  const signOut = () => void supabase.auth.signOut()

  return (
    <div className="fleet-app">
      <header className="fleet-header">
        <div className="fleet-wrap fleet-top">
          <img src="/icons/icon.svg?v=3" alt="" width={40} height={40} />
          <div className="fleet-brand">
            <b>¿Cuánto Falta? Flota</b>
            <span>{company?.name ?? 'Panel para empresas de buses'}</span>
          </div>
          {session && (
            <button type="button" className="fleet-signout" onClick={signOut}>
              Cerrar sesión
            </button>
          )}
        </div>
      </header>

      <main className="fleet-wrap fleet-main">
        {authLoading && <p className="fleet-note" role="status">Revisando tu sesión...</p>}

        {!authLoading && !session && <FleetLogin />}

        {session && companies.status === 'loading' && (
          <p className="fleet-note" role="status">Buscando tu empresa...</p>
        )}

        {session && companies.status === 'error' && (
          <div className="fleet-card">
            <p className="alert alert--error" role="alert">
              No pudimos cargar tu empresa. Revisá tu conexión y probá de nuevo.
            </p>
            <button type="button" className="btn btn--primary" onClick={() => setAttempt((n) => n + 1)}>
              Reintentar
            </button>
          </div>
        )}

        {session && companies.status === 'ready' && companies.companies.length === 0 && (
          <div className="fleet-card">
            <h2 className="fleet-title">Esta cuenta no tiene una empresa</h2>
            <p className="fleet-sub">
              El panel de flota es para dueños de empresas de buses. Si ya contrataste el panel,
              pedí que asocien tu cuenta a tu empresa.
            </p>
          </div>
        )}

        {companies.status === 'ready' && companies.companies.length > 1 && (
          <label className="field fleet-company-picker">
            <span>Empresa</span>
            <select value={companyId ?? ''} onChange={(e) => setCompanyId(Number(e.target.value))}>
              {companies.companies.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </label>
        )}

        {session && company && !isFleetPlanEnabled() && (
          <FleetDashboard key={company.id} companyId={company.id} />
        )}
        {session && company && isFleetPlanEnabled() && (
          <FleetPlanPanel key={company.id} companyId={company.id}>
            <FleetDashboard companyId={company.id} />
          </FleetPlanPanel>
        )}
      </main>
    </div>
  )
}

export default FleetApp
