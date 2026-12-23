// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useTransitData, type TransitDataState } from './useTransitData'

const mock = vi.hoisted(() => ({ tables: {} as Record<string, unknown> }))
vi.mock('../lib/supabase', () => ({ supabase: {
  from: (table: string) => {
    const builder = {
      select: () => builder, order: () => builder, eq: () => builder, single: () => builder,
      abortSignal: () => builder,
      then: (resolve: (value: unknown) => void) => resolve({ data: mock.tables[table], error: null }),
    }
    return builder
  },
  realtime: { setAuth: async () => {} },
  channel: () => {
    const channel = { on: () => channel, subscribe: () => channel }
    return channel
  },
  removeChannel: () => {},
} }))

let root: Root
let state: TransitDataState
function Probe() { state = useTransitData(); return null }

const path = [[13.7, -89.24], [13.7, -89.2]]
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  mock.tables = {
    routes: [
      { id: 1, name: 'Ruta demo', direction: 'Centro', path },
      { id: 2, name: 'Ruta 102', direction: 'La Libertad', path },
    ],
    stops: [
      { id: 1, route_id: 1, seq: 1, name: 'Parada A', lat: 13.7, lng: -89.24 },
      { id: 7, route_id: 2, seq: 1, name: 'Cementerio', lat: 13.69, lng: -89.2 },
      { id: 2, route_id: 1, seq: 2, name: 'Parada B', lat: 13.7, lng: -89.2 },
    ],
    destinations: [],
    vehicles: [
      { id: 1, route_id: 1, public_label: 'Micro 1' },
      { id: 2, route_id: 2, public_label: 'Micro 2' },
    ],
    vehicle_status: { vehicle_id: 1, lat: null, lng: null, source: 'gps', is_active: false, updated_at: '2026-12-23T00:00:00Z' },
  }
  root = createRoot(document.createElement('div'))
})
afterEach(() => { act(() => root.unmount()); vi.clearAllMocks() })

it('el pasajero solo recibe las paradas de la ruta de su bus', async () => {
  await act(async () => root.render(<Probe />))
  expect(state.route?.id).toBe(1)
  expect(state.vehicle?.id).toBe(1)
  expect(state.stops.map((s) => s.id)).toEqual([1, 2])
  // El motorista sigue viendo todas las rutas y buses.
  expect(state.routes).toHaveLength(2)
  expect(state.vehicles).toHaveLength(2)
})

it('la ruta del pasajero sale de su bus, no del orden de las rutas', async () => {
  mock.tables.vehicles = [{ id: 1, route_id: 2, public_label: 'Micro 1' }]
  await act(async () => root.render(<Probe />))
  expect(state.route?.id).toBe(2)
  expect(state.stops.map((s) => s.id)).toEqual([7])
})
