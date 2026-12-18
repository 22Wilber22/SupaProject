// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DriverView } from './DriverView'
import type { RouteRow, VehicleStatusRow } from '../types/transit'

const mock = vi.hoisted(() => ({ send: vi.fn(), update: vi.fn() }))
vi.mock('../lib/liveApi', () => ({ publishLivePosition: mock.send }))

vi.mock('../lib/supabase', () => ({ supabase: {
  auth: {
    getSession: async () => ({ data: { session: { user: { id: 'one' } } } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    signOut: async () => ({}),
  },
  from: (table: string) => {
    if (table === 'drivers') {
      return { select: () => ({ abortSignal: () => ({
        maybeSingle: async () => ({ data: { user_id: 'one', display_name: 'Ana', vehicle_id: 7 }, error: null }),
      }) }) }
    }
    return { update: (patch: unknown) => ({ eq: (_col: string, id: number) => ({ select: () => ({
      single: () => mock.update(patch, id),
    }) }) }) }
  },
} }))

const route: RouteRow = { id: 1, name: 'Ruta demo', direction: 'Centro', path: [[13.70, -89.24], [13.70, -89.20]] }
let container: HTMLDivElement
let root: Root
let saved: VehicleStatusRow[]

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers()
  vi.setSystemTime(Date.UTC(2026, 11, 18, 18, 0, 0))
  saved = []
  mock.send.mockResolvedValue(true)
  mock.update.mockImplementation(async (patch: Record<string, unknown>, id: number) => ({
    data: { vehicle_id: id, lat: null, lng: null, source: 'sim', is_active: true, ...patch, updated_at: new Date().toISOString() },
    error: null,
  }))
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})
afterEach(() => { act(() => root.unmount()); container.remove(); vi.useRealTimers(); vi.clearAllMocks() })

const button = (text: string) => Array.from(container.querySelectorAll('button')).find(b => b.textContent?.trim() === text)!

async function startSim() {
  await act(async () => {
    root.render(<DriverView routes={[route]} route={route} vehicle={{ id: 7, route_id: 1, public_label: 'Micro 7' }}
      vehicleStatus={null} onStatusSaved={(next) => saved.push(next)} />)
  })
  await act(async () => button('Confirmar ruta').click())
  await act(async () => button('Auto').click())
}

it('manda cada posición en vivo y solo la guarda en la tabla cada 6 s', async () => {
  await startSim()
  expect(mock.send).toHaveBeenCalledTimes(1)
  expect(mock.send.mock.calls[0][0]).toEqual({
    vehicle_id: 7, source: 'sim', is_active: true, lat: expect.any(Number), lng: expect.any(Number),
  })
  expect(mock.update).toHaveBeenCalledTimes(1)

  await act(async () => vi.advanceTimersByTime(2500))
  await act(async () => vi.advanceTimersByTime(2500))
  expect(mock.send).toHaveBeenCalledTimes(3)
  expect(mock.update).toHaveBeenCalledTimes(1)

  await act(async () => vi.advanceTimersByTime(2500))
  expect(mock.send).toHaveBeenCalledTimes(4)
  expect(mock.update).toHaveBeenCalledTimes(2)
  expect(saved).toHaveLength(4)
  expect(container.querySelector('[role="alert"]')).toBeNull()
})

it('al detener guarda en la tabla y avisa en vivo con la última posición', async () => {
  await startSim()
  await act(async () => vi.advanceTimersByTime(2500))
  const lastLat = mock.send.mock.calls.at(-1)![0].lat
  await act(async () => button('Detener').click())
  expect(mock.send.mock.calls.at(-1)![0]).toMatchObject({ vehicle_id: 7, is_active: false, lat: lastLat })
  expect(mock.update).toHaveBeenLastCalledWith({ is_active: false, source: 'sim' }, 7)
})

it('si el servidor rechaza el envío en vivo, lo muestra sin texto crudo', async () => {
  mock.send.mockResolvedValue(false)
  await startSim()
  await act(async () => vi.advanceTimersByTime(2500))
  const alert = container.querySelector('[role="alert"]')?.textContent ?? ''
  expect(alert).toContain('No se pudo enviar la ubicación')
  expect(saved).toHaveLength(1)
})
