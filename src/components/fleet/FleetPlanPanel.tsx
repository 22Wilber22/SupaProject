import { useEffect, useState, type ReactNode } from 'react'
import {
  fetchFleetPlan,
  formatCents,
  planBreakdown,
  planDates,
  planHeadline,
  type FleetPlan,
} from '../../lib/fleetPlan'

type PlanState = { status: 'loading' } | { status: 'error' } | { status: 'ready'; plan: FleetPlan }

/**
 * Muestra el plan de la empresa arriba del panel. Solo se monta con VITE_PLAN_PAGO_FLOTA=true.
 * Si el plan no carga, el panel sigue funcionando: el corte lo hace Supabase, no esta pantalla.
 */
export function FleetPlanPanel({ companyId, children }: { companyId: number; children: ReactNode }) {
  const [state, setState] = useState<PlanState>({ status: 'loading' })

  useEffect(() => {
    let cancelled = false
    fetchFleetPlan(companyId)
      .then((plan) => {
        if (!cancelled) setState({ status: 'ready', plan })
      })
      .catch(() => {
        if (!cancelled) setState({ status: 'error' })
      })
    return () => {
      cancelled = true
    }
  }, [companyId])

  if (state.status !== 'ready') {
    return (
      <>
        {state.status === 'error' && (
          <p className="fleet-note" role="status">No pudimos cargar tu plan.</p>
        )}
        {children}
      </>
    )
  }

  const { plan } = state
  return (
    <>
      <section className="fleet-card fleet-plan" aria-labelledby="fleet-plan-title">
        <div>
          <h2 id="fleet-plan-title">{planHeadline(plan)}</h2>
          <p className="fleet-note">{planDates(plan)}</p>
        </div>
        <div>
          <p className="fleet-plan__amount">
            {plan.monthly_cents == null ? (
              <>Precio <b>a convenir</b></>
            ) : (
              <><b>{formatCents(plan.monthly_cents)}</b> al mes</>
            )}
            {(plan.state === 'prueba' || plan.state === 'sin_empezar') && ' después de la prueba'}
          </p>
          <p className="fleet-note">{planBreakdown(plan)}</p>
        </div>
      </section>
      {plan.blocked ? (
        <p className="alert alert--warn" role="status">
          Para volver a ver tus buses y sus vueltas, renová tu plan por transferencia. Se activa
          cuando confirmemos el pago.
        </p>
      ) : (
        children
      )}
    </>
  )
}
