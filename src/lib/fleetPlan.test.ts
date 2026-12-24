import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('./supabase', () => ({ supabase: {} }))

import {
  formatPlanDate,
  isFleetPlanEnabled,
  planBreakdown,
  planDates,
  planHeadline,
  type FleetPlan,
} from './fleetPlan'

const plan: FleetPlan = {
  state: 'prueba',
  blocked: false,
  trial_ends_on: '2027-01-22',
  paid_until: null,
  days_left: 12,
  active_buses: 4,
  tier_name: 'Mediano',
  tier_max_buses: 10,
  monthly_cents: 6000,
  trial_days: 30,
  trial_max_buses: 3,
  active_days: 30,
}

afterEach(() => vi.unstubAllEnvs())

describe('VITE_PLAN_PAGO_FLOTA', () => {
  it('sin definir está apagada', () => {
    vi.stubEnv('VITE_PLAN_PAGO_FLOTA', undefined)
    expect(isFleetPlanEnabled()).toBe(false)
  })

  it.each(['', 'false', '0', '1', 'TRUE', 'si'])('«%s» la deja apagada', (value) => {
    vi.stubEnv('VITE_PLAN_PAGO_FLOTA', value)
    expect(isFleetPlanEnabled()).toBe(false)
  })

  it('solo «true» la enciende', () => {
    vi.stubEnv('VITE_PLAN_PAGO_FLOTA', 'true')
    expect(isFleetPlanEnabled()).toBe(true)
  })
})

describe('textos del plan', () => {
  it('la fecha no se corre de día por la zona horaria', () => {
    expect(formatPlanDate('2027-01-01')).toBe('1 de enero de 2027')
  })

  it('cada estado dice en qué va', () => {
    expect(planHeadline(plan)).toBe('Prueba gratis: te quedan 12 días')
    expect(planHeadline({ ...plan, days_left: 1 })).toBe('Tu prueba gratis termina hoy')
    expect(planHeadline({ ...plan, state: 'sin_empezar' })).toBe('Tu prueba gratis todavía no empieza')
    expect(planHeadline({ ...plan, state: 'vencido' })).toBe('Tu prueba gratis terminó')
    const paid = { ...plan, paid_until: '2027-02-22' }
    expect(planHeadline({ ...paid, state: 'pagado' })).toBe('Tu plan está al día')
    expect(planHeadline({ ...paid, state: 'vencido' })).toBe('Tu plan está vencido')
    expect(planDates({ ...paid, state: 'pagado' })).toBe('Pagado hasta el 22 de febrero de 2027.')
    expect(planDates({ ...paid, state: 'vencido' })).toBe('Venció el 22 de febrero de 2027.')
    expect(planDates({ ...plan, state: 'sin_empezar' })).toBe('Incluye 30 días con hasta 3 buses.')
  })

  it('explica el escalón, el precio acordado y el precio a convenir', () => {
    expect(planBreakdown(plan)).toBe('Plan Mediano, hasta 10 buses. 4 buses activos en los últimos 30 días.')
    const noTier = { ...plan, tier_name: null, tier_max_buses: null }
    expect(planBreakdown({ ...noTier, monthly_cents: 15000 })).toBe(
      'Precio acordado con tu empresa. 4 buses activos en los últimos 30 días.'
    )
    expect(planBreakdown({ ...noTier, active_buses: 25, monthly_cents: null })).toBe(
      'Tu flota pasa del plan más grande. 25 buses activos en los últimos 30 días.'
    )
  })
})
