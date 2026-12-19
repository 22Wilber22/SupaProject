// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useTransitData, type TransitDataState } from './useTransitData'

type FakeChannel = { topic: string; options: unknown; event: unknown; status: (status: string) => void; update: (message: unknown) => void }
const mock = vi.hoisted(() => ({ query: vi.fn(), channels: [] as FakeChannel[], remove: vi.fn(), setAuth: vi.fn(async () => {}) }))
vi.mock('../lib/supabase', () => ({ supabase: {
  from: (table: string) => {
    let signal: AbortSignal
    const builder = {
      select: () => builder, order: () => builder, eq: () => builder, single: () => builder,
      abortSignal: (next: AbortSignal) => { signal = next; return builder },
      then: (resolve: (value: unknown) => void, reject: (reason: unknown) => void) => mock.query(table, signal).then(resolve, reject),
    }
    return builder
  },
  realtime: { setAuth: mock.setAuth },
  channel: (topic: string, options: unknown) => {
    const callbacks: FakeChannel = { topic, options, event: null, status: () => {}, update: () => {} }
    mock.channels.push(callbacks)
    const channel = {
      on: (type: string, filter: { event: string }, callback: FakeChannel['update']) => { callbacks.event = { type, ...filter }; callbacks.update = callback; return channel },
      subscribe: (callback: typeof callbacks.status) => { callbacks.status = callback; return channel },
    }
    return channel
  },
  removeChannel: mock.remove,
} }))
let root: Root
let state: TransitDataState
const data = (table: string) => ({ data: table === 'vehicle_status' ? { vehicle_id: 1, is_active: true } : [], error: null })
function Probe() { state = useTransitData(); return null }
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers()
  mock.channels.length = 0
  mock.query.mockImplementation(async (table: string) => data(table))
  root = createRoot(document.createElement('div'))
})
afterEach(() => { act(() => root.unmount()); vi.useRealTimers(); vi.clearAllMocks() })
async function mount() { await act(async () => root.render(<Probe />)) }
const live = (payload: Record<string, unknown>) => ({ type: 'broadcast', event: 'posicion', payload })
const position = { vehicle_id: 1, lat: 13.7, lng: -89.22, source: 'gps', is_active: true }
it('captura rechazo de red y recupera las consultas con reload', async () => {
  mock.query.mockRejectedValue(new Error('Network internal detail'))
  await mount()
  expect(state.loading).toBe(false)
  expect(state.error).toContain('Revisá tu conexión')
  expect(state.error).not.toContain('internal')
  mock.query.mockImplementation(async (table: string) => data(table))
  await act(async () => state.reload())
  expect(state.error).toBeNull()
  expect(state.loading).toBe(false)
  expect(mock.query).toHaveBeenCalledTimes(10)
})
it('maneja errores devueltos por Supabase sin exponer detalles', async () => {
  mock.query.mockResolvedValue({ data: null, error: { message: 'secret internal SQL' } })
  await mount()
  expect(state.loading).toBe(false)
  expect(state.error).not.toContain('SQL')
  expect(state.error).toContain('No pudimos')
})
it.each(['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'])('reconecta después de %s e ignora el canal anterior', async status => {
  await mount()
  const old = mock.channels[0]
  act(() => old.status(status))
  expect(state.realtimeState).toBe('error')
  await act(async () => state.reload())
  expect(mock.remove).toHaveBeenCalledOnce()
  expect(mock.channels).toHaveLength(2)
  expect(state.realtimeState).toBe('connecting')
  act(() => old.status('SUBSCRIBED'))
  expect(state.realtimeState).toBe('connecting')
  act(() => old.update(live({ ...position, lat: 13.9 })))
  expect(state.vehicleStatus?.lat).toBeNull()
  act(() => mock.channels[1].status('SUBSCRIBED'))
  expect(state.realtimeState).toBe('subscribed')
})
it('sale de carga y de conexión inicial después de 15 segundos sin respuesta', async () => {
  mock.query.mockImplementation((_table: string, signal: AbortSignal) => new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true })
  }))
  await mount()
  expect(state.loading).toBe(true)
  await act(async () => vi.advanceTimersByTime(15000))
  expect(state.loading).toBe(false)
  expect(state.error).toContain('No pudimos')
  expect(state.realtimeState).toBe('error')
})
it('una consulta antigua no pisa el resultado de un reintento', async () => {
  const pending: ((value: unknown) => void)[] = []
  mock.query.mockImplementation(() => new Promise(resolve => pending.push(resolve)))
  await mount()
  mock.query.mockImplementation(async (table: string) => data(table))
  await act(async () => state.reload())
  await act(async () => pending.forEach(resolve => resolve({ data: null, error: { message: 'old error' } })))
  expect(state.error).toBeNull()
  expect(state.vehicleStatus?.vehicle_id).toBe(1)
})
it('escucha el canal privado del bus por Broadcast, no postgres_changes', async () => {
  await mount()
  expect(mock.setAuth).toHaveBeenCalled()
  expect(mock.channels[0].topic).toBe('vehiculo:1')
  expect(mock.channels[0].options).toEqual({ config: { private: true } })
  expect(mock.channels[0].event).toEqual({ type: 'broadcast', event: 'posicion' })
})
it('aplica una posición válida con la hora de llegada', async () => {
  await mount()
  vi.setSystemTime(Date.UTC(2026, 11, 18, 18, 0, 0))
  act(() => mock.channels[0].update(live({ ...position, updated_at: '2000-01-01T00:00:00Z' })))
  expect(state.vehicleStatus).toEqual({ ...position, updated_at: '2026-12-18T18:00:00.000Z' })
})
it.each([
  ['de otro bus', { ...position, vehicle_id: 2 }],
  ['fuera de El Salvador', { ...position, lat: 48.85 }],
  ['con campos inválidos', { ...position, source: '<img src=x>' }],
])('descarta una posición %s', async (_name, payload) => {
  await mount()
  act(() => mock.channels[0].update(live(payload)))
  // La carga inicial pasa por sanitizeVehicleStatus: sin posición, el bus queda inactivo.
  expect(state.vehicleStatus).toEqual({ vehicle_id: 1, lat: null, lng: null, source: 'gps', is_active: false, updated_at: new Date(0).toISOString() })
})
it('la carga inicial no pisa una posición en vivo más nueva', async () => {
  let resolveStatus!: (value: unknown) => void
  mock.query.mockImplementation((table: string) => table === 'vehicle_status'
    ? new Promise(resolve => { resolveStatus = resolve })
    : Promise.resolve(data(table)))
  await mount()
  act(() => mock.channels[0].update(live(position)))
  await act(async () => resolveStatus({ data: { ...position, lat: 13.6 }, error: null }))
  expect(state.vehicleStatus?.lat).toBe(13.7)
})
