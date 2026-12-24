// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const XSS = '<img src=x onerror="window.__hackFlota=1">'

const mock = vi.hoisted(() => ({
  session: null as null | { user: { id: string } },
  tables: {} as Record<string, { data: unknown; error: unknown }>,
  calls: [] as { table: string; ops: [string, unknown[]][] }[],
  signIn: vi.fn(),
  signOut: vi.fn(),
  listener: null as null | ((event: string, session: unknown) => void),
  channelFilter: undefined as string | undefined,
}))

vi.mock('../../lib/supabase', () => {
  const query = (table: string) => {
    const call = { table, ops: [] as [string, unknown[]][] }
    mock.calls.push(call)
    const builder: Record<string, unknown> = {}
    for (const op of ['select', 'order', 'eq', 'in', 'gte', 'limit']) {
      builder[op] = (...args: unknown[]) => {
        call.ops.push([op, args])
        return builder
      }
    }
    builder.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
      Promise.resolve(mock.tables[table] ?? { data: [], error: null }).then(resolve, reject)
    return builder
  }
  const channel = {
    on: (_type: string, opts: { filter?: string }) => {
      mock.channelFilter = opts.filter
      return channel
    },
    subscribe: (cb: (s: string) => void) => {
      cb('SUBSCRIBED')
      return channel
    },
  }
  return {
    supabase: {
      auth: {
        getSession: async () => ({ data: { session: mock.session } }),
        onAuthStateChange: (listener: (event: string, session: unknown) => void) => {
          mock.listener = listener
          return { data: { subscription: { unsubscribe() {} } } }
        },
        signInWithPassword: mock.signIn,
        signOut: mock.signOut,
      },
      from: query,
      channel: () => channel,
      removeChannel: async () => {},
    },
  }
})

// Leaflet tiene su propia prueba; aquí solo interesa el panel.
vi.mock('./FleetMap', () => ({
  FleetMap: () => <div data-testid="mapa" />,
}))

import { FleetApp } from './FleetApp'

let container: HTMLDivElement
let root: Root
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  mock.session = null
  mock.tables = {}
  mock.calls = []
  mock.channelFilter = undefined
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.clearAllMocks()
})

async function render() {
  await act(async () => {
    root.render(<FleetApp />)
  })
  // Deja terminar las consultas encadenadas (empresa -> buses -> rutas).
  for (let i = 0; i < 5; i += 1) await act(async () => {})
}

const text = () => container.textContent ?? ''

const now = new Date().toISOString()
function fleetRows() {
  return [
    {
      vehicle_id: 1,
      vehicles: {
        id: 1,
        route_id: 1,
        public_label: 'Micro 1',
        vehicle_status: { vehicle_id: 1, lat: 13.7, lng: -89.22, source: 'gps', is_active: true, updated_at: now },
        drivers: { display_name: XSS },
      },
    },
    {
      vehicle_id: 2,
      vehicles: {
        id: 2,
        route_id: 1,
        public_label: 'Micro 2',
        vehicle_status: [{ vehicle_id: 2, lat: null, lng: null, source: 'gps', is_active: false, updated_at: now }],
        drivers: [],
      },
    },
  ]
}

function withFleet() {
  mock.session = { user: { id: 'duenio' } }
  mock.tables.fleet_companies = { data: [{ id: 7, name: 'Transportes 102' }], error: null }
  mock.tables.fleet_vehicles = { data: fleetRows(), error: null }
  mock.tables.routes = {
    data: [{ id: 1, name: '102', direction: 'Ida', path: [[13.7, -89.24], [13.7, -89.2]] }],
    error: null,
  }
  mock.tables.stops = {
    data: [
      { id: 10, route_id: 1, seq: 1, name: 'Terminal oeste', lat: 13.7, lng: -89.24 },
      { id: 11, route_id: 1, seq: 2, name: 'Medio', lat: 13.7, lng: -89.22 },
      { id: 12, route_id: 1, seq: 3, name: 'Terminal este', lat: 13.7, lng: -89.2 },
    ],
    error: null,
  }
}

it('sin sesión muestra el ingreso y no consulta datos de flota', async () => {
  await render()
  expect(text()).toContain('Entrá a tu panel de flota')
  expect(mock.calls).toEqual([])
})

it('el error de Supabase se muestra en español, sin el texto crudo', async () => {
  mock.signIn.mockResolvedValue({ error: { message: 'Invalid login credentials' } })
  await render()
  const email = container.querySelector('input[type="email"]') as HTMLInputElement
  const pass = container.querySelector('input[type="password"]') as HTMLInputElement
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  await act(async () => {
    setValue.call(email, ' duenio@ejemplo.com ')
    email.dispatchEvent(new Event('input', { bubbles: true }))
    setValue.call(pass, 'secreta')
    pass.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await act(async () => {
    container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  })
  expect(mock.signIn).toHaveBeenCalledWith({ email: 'duenio@ejemplo.com', password: 'secreta' })
  expect(container.querySelector('[role="alert"]')?.textContent).toBe('Correo o contraseña incorrectos.')
})

it('una cuenta sin empresa no ve ningún panel', async () => {
  mock.session = { user: { id: 'cualquiera' } }
  mock.tables.fleet_companies = { data: [], error: null }
  await render()
  expect(text()).toContain('Esta cuenta no tiene una empresa')
  expect(mock.calls.map((c) => c.table)).toEqual(['fleet_companies'])
})

it('el dueño ve sus buses, filtrados por su empresa', async () => {
  withFleet()
  await render()
  expect(text()).toContain('Transportes 102')
  expect(text()).toContain('1 de 2 buses va en ruta')
  expect(text()).toContain('Sin motorista · Micro 2')
  const busesQuery = mock.calls.find((c) => c.table === 'fleet_vehicles')!
  expect(busesQuery.ops).toContainEqual(['eq', ['company_id', 7]])
  expect(mock.channelFilter).toBe('vehicle_id=in.(1,2)')
})

it('un nombre con HTML se muestra como texto, no como etiqueta', async () => {
  withFleet()
  await render()
  expect(text()).toContain(XSS)
  expect(container.querySelector('img[src="x"]')).toBeNull()
  expect((window as unknown as { __hackFlota?: number }).__hackFlota).toBeUndefined()
})

it('si falla la carga de buses ofrece reintentar', async () => {
  withFleet()
  mock.tables.fleet_vehicles = { data: null, error: { message: 'boom' } }
  await render()
  expect(text()).toContain('No pudimos cargar tus buses')
  expect(text()).not.toContain('boom')
  mock.tables.fleet_vehicles = { data: fleetRows(), error: null }
  const retry = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Reintentar')!
  await act(async () => retry.click())
  for (let i = 0; i < 5; i += 1) await act(async () => {})
  expect(text()).toContain('1 de 2 buses va en ruta')
})

it('la pestaña de vueltas cuenta ida y regreso', async () => {
  withFleet()
  const t = (min: number) => new Date(Date.now() - min * 60000).toISOString()
  mock.tables.fleet_terminal_events = {
    data: [
      { id: 1, vehicle_id: 1, stop_id: 10, kind: 'salida', driver_name: 'Ana', happened_at: t(100) },
      { id: 2, vehicle_id: 1, stop_id: 12, kind: 'llegada', driver_name: 'Ana', happened_at: t(55) },
      { id: 3, vehicle_id: 1, stop_id: 12, kind: 'salida', driver_name: 'Ana', happened_at: t(50) },
      { id: 4, vehicle_id: 1, stop_id: 10, kind: 'llegada', driver_name: 'Ana', happened_at: t(5) },
      // Un evento de un bus de otra empresa (no debería llegar por RLS) se descarta igual.
      { id: 5, vehicle_id: 99, stop_id: 10, kind: 'salida', driver_name: 'Otro', happened_at: t(5) },
    ],
    error: null,
  }
  await render()
  const tab = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Vueltas de hoy')!
  await act(async () => tab.click())
  expect(text()).toContain('Vuelta promedio: 95 min')
  expect(container.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('1')
  expect(text()).not.toContain('Otro')
})
