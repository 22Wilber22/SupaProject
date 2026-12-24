import { supabase } from './supabase'

/**
 * Plan de pago del panel de flota (ver docs/panel-flota.md).
 * La variable solo muestra u oculta el plan: cualquiera puede leer el código del navegador.
 * Quién pierde acceso lo decide Supabase (supabase/plan-flota.sql), también apagado de fábrica.
 */
export function isFleetPlanEnabled(): boolean {
  return import.meta.env.VITE_PLAN_PAGO_FLOTA === 'true'
}

export type FleetPlanState = 'sin_empezar' | 'prueba' | 'pagado' | 'vencido'

/** Una fila de public.fleet_my_plan(). Los precios van en centavos de dólar. */
export interface FleetPlan {
  state: FleetPlanState
  /** Venció y los límites están encendidos en la base: el dueño ya no recibe sus buses. */
  blocked: boolean
  trial_ends_on: string | null
  paid_until: string | null
  days_left: number
  active_buses: number
  /** null si el precio es acordado con la empresa o a convenir. */
  tier_name: string | null
  tier_max_buses: number | null
  /** null = a convenir: tiene más buses que el escalón más grande. */
  monthly_cents: number | null
  trial_days: number
  trial_max_buses: number
  active_days: number
}

export async function fetchFleetPlan(companyId: number): Promise<FleetPlan> {
  const { data, error } = await supabase.rpc('fleet_my_plan', { p_company_id: companyId })
  if (error) throw error
  const plan = (data as FleetPlan[] | null)?.[0]
  if (!plan) throw new Error('fleet_my_plan no devolvió un plan')
  return plan
}

const moneyFormat = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })

export function formatCents(cents: number): string {
  return moneyFormat.format(cents / 100)
}

const dateFormat = new Intl.DateTimeFormat('es-SV', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})

/** «2027-01-22» -> «22 de enero de 2027», sin correrse de día por la zona horaria. */
export function formatPlanDate(isoDate: string): string {
  return dateFormat.format(new Date(`${isoDate}T00:00:00Z`))
}

function count(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}

export function planHeadline(plan: FleetPlan): string {
  switch (plan.state) {
    case 'sin_empezar':
      return 'Tu prueba gratis todavía no empieza'
    case 'prueba':
      if (plan.days_left <= 1) return 'Tu prueba gratis termina hoy'
      return `Prueba gratis: te quedan ${plan.days_left} días`
    case 'pagado':
      return 'Tu plan está al día'
    case 'vencido':
      return plan.paid_until ? 'Tu plan está vencido' : 'Tu prueba gratis terminó'
  }
}

export function planDates(plan: FleetPlan): string {
  switch (plan.state) {
    case 'sin_empezar':
      return `Incluye ${count(plan.trial_days, 'día', 'días')} con hasta ${count(plan.trial_max_buses, 'bus', 'buses')}.`
    case 'prueba':
      return plan.trial_ends_on ? `Último día: ${formatPlanDate(plan.trial_ends_on)}.` : ''
    case 'pagado':
      return plan.paid_until ? `Pagado hasta el ${formatPlanDate(plan.paid_until)}.` : ''
    case 'vencido': {
      const last = plan.paid_until ?? plan.trial_ends_on
      return last ? `Venció el ${formatPlanDate(last)}.` : ''
    }
  }
}

/** Cómo sale el monto del mes, p. ej. «Plan Básico, hasta 3 buses. 2 buses activos en...». */
export function planBreakdown(plan: FleetPlan): string {
  const active = `${count(plan.active_buses, 'bus activo', 'buses activos')} en los últimos ${plan.active_days} días.`
  if (plan.monthly_cents == null) return `Tu flota pasa del plan más grande. ${active}`
  if (plan.tier_name == null || plan.tier_max_buses == null) return `Precio acordado con tu empresa. ${active}`
  return `Plan ${plan.tier_name}, hasta ${count(plan.tier_max_buses, 'bus', 'buses')}. ${active}`
}
