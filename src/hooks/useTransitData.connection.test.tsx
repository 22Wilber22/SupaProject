// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useTransitData, type TransitDataState } from './useTransitData'

const mock = vi.hoisted(() => ({ query: vi.fn(), channels: [] as { status: (status: string) => void; update: (payload: unknown) => void }[], remove: vi.fn() }))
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
  channel: () => {
    const callbacks = { status: (_status: string) => {}, update: (_payload: unknown) => {} }
    mock.channels.push(callbacks)
    const channel = {
      on: (_event: unknown, _filter: unknown, callback: typeof callbacks.update) => { callbacks.update = callback; return channel },
      subscribe: (callback: typeof callbacks.status) => { callbacks.status = callback; return channel },
    }
    return channel
  },
  removeChannel: mock.remove,
} }))
let root: Root
let state: TransitDataState
const statusRow = (vehicle_id: number) => ({ vehicle_id, lat: 13.7, lng: -89.2, source: 'gps', is_active: true, updated_at: '2026-12-18T18:00:00Z' })
const data = (table: string) => ({ data: table === 'vehicle_status' ? statusRow(1) : [], error: null })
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
  act(() => old.update({ new: statusRow(99) }))
  expect(state.vehicleStatus?.vehicle_id).toBe(1)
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
it('descarta una posición inválida que llega en vivo', async () => {
  await mount()
  act(() => mock.channels[0].update({ new: { ...statusRow(1), lat: 40 } }))
  expect(state.vehicleStatus?.lat).toBe(13.7)
  act(() => mock.channels[0].update({ new: { ...statusRow(1), lat: 13.8 } }))
  expect(state.vehicleStatus?.lat).toBe(13.8)
})
