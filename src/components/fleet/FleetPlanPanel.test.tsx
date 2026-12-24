// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const mock = vi.hoisted(() => ({
  rpc: vi.fn(),
  tables: [] as string[],
}))

vi.mock('../../lib/supabase', () => {
  const rows: Record<string, unknown[]> = {
    fleet_companies: [{ id: 7, name: 'Transportes 102' }],
    fleet_vehicles: [
      {
        vehicle_id: 1,
        vehicles: { id: 1, route_id: 1, public_label: 'Micro 1', vehicle_status: null, drivers: null },
      },
    ],
  }
  const query = (table: string) => {
    mock.tables.push(table)
    const builder: Record<string, unknown> = {}
    for (const op of ['select', 'order', 'eq', 'in', 'gte', 'limit']) builder[op] = () => builder
    builder.then = (resolve: (v: unknown) => unknown) =>
      Promise.resolve({ data: rows[table] ?? [], error: null }).then(resolve)
    return builder
  }
  const channel = {
    on: () => channel,
    subscribe: (cb: (s: string) => void) => {
      cb('SUBSCRIBED')
      return channel
    },
  }
  return {
    supabase: {
      auth: {
        getSession: async () => ({ data: { session: { user: { id: 'duenio' } } } }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
        signOut: vi.fn(),
      },
      from: query,
      rpc: mock.rpc,
      channel: () => channel,
      removeChannel: async () => {},
    },
  }
})

vi.mock('./FleetMap', () => ({ FleetMap: () => <div data-testid="mapa" /> }))

import { FleetApp } from './FleetApp'

const PLAN = {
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

let container: HTMLDivElement
let root: Root
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-24T18:00:00Z') })
  mock.tables = []
  mock.rpc.mockReset()
  mock.rpc.mockResolvedValue({ data: [PLAN], error: null })
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

async function render(flag: string | undefined) {
  vi.stubEnv('VITE_PLAN_PAGO_FLOTA', flag)
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  await act(async () => {
    root.render(<FleetApp />)
  })
  for (let i = 0; i < 6; i += 1) await act(async () => {})
  return container.textContent ?? ''
}

// Lo que mostraba el panel antes de existir el plan: pestañas y tablero, nada más en <main>.
it.each([undefined, 'false'])('con la variable en %s el panel queda como antes y no pide el plan', async (flag) => {
  const text = await render(flag)
  expect(mock.rpc).not.toHaveBeenCalled()
  expect(mock.tables).toEqual(['fleet_companies', 'fleet_vehicles', 'routes', 'stops', 'fleet_terminal_events'])
  expect(text).toContain('0 de 1 bus van en ruta')
  expect(text).not.toMatch(/plan|prueba|\$/i)
  expect(container.querySelector('.fleet-plan')).toBeNull()
  expect(container.querySelector('main')!.firstElementChild!.className).toBe('fleet-tabs')
})

it('encendida muestra la prueba, el monto y el mismo tablero sin cargarlo dos veces', async () => {
  const text = await render('true')
  expect(mock.rpc).toHaveBeenCalledExactlyOnceWith('fleet_my_plan', { p_company_id: 7 })
  expect(text).toContain('Prueba gratis: te quedan 12 días')
  expect(text).toContain('$60.00 al mes después de la prueba')
  expect(text).toContain('Plan Mediano, hasta 10 buses')
  expect(text).toContain('0 de 1 bus van en ruta')
  expect(mock.tables.filter((t) => t === 'fleet_vehicles')).toHaveLength(1)
})

it('con más buses que el plan más grande dice a convenir, sin monto', async () => {
  mock.rpc.mockResolvedValue({
    data: [{ ...PLAN, active_buses: 25, tier_name: null, tier_max_buses: null, monthly_cents: null }],
    error: null,
  })
  const text = await render('true')
  expect(text).toContain('Precio a convenir')
  expect(text).not.toContain('$')
})

it('una empresa vencida sin límites encendidos sigue viendo sus buses', async () => {
  mock.rpc.mockResolvedValue({ data: [{ ...PLAN, state: 'vencido', days_left: 0 }], error: null })
  const text = await render('true')
  expect(text).toContain('Tu prueba gratis terminó')
  expect(text).toContain('0 de 1 bus van en ruta')
})

it('una empresa cortada ve cómo renovar en vez de un tablero vacío', async () => {
  mock.rpc.mockResolvedValue({
    data: [{ ...PLAN, state: 'vencido', blocked: true, days_left: 0, paid_until: '2026-12-01' }],
    error: null,
  })
  const text = await render('true')
  expect(text).toContain('Tu plan está vencido')
  expect(text).toContain('renová tu plan por transferencia')
  expect(container.querySelector('.fleet-tabs')).toBeNull()
})

it.each([
  ['falla la consulta', { data: null, error: { message: 'boom' } }],
  ['falta aplicar el SQL', { data: null, error: { code: 'PGRST202', message: 'boom' } }],
  ['no hay plan', { data: [], error: null }],
])('si %s, el tablero sigue y no se ve el error crudo', async (_caso, response) => {
  mock.rpc.mockResolvedValue(response)
  const text = await render('true')
  expect(text).toContain('No pudimos cargar tu plan')
  expect(text).not.toContain('boom')
  expect(text).toContain('0 de 1 bus van en ruta')
})
