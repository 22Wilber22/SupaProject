import { afterEach, expect, it, vi } from 'vitest'

const mock = vi.hoisted(() => ({ insert: vi.fn(), abortSignal: vi.fn(), from: vi.fn() }))
vi.mock('./supabase', () => ({
  supabase: { from: mock.from },
}))

import { sendTrailPoints } from './trailApi'

const points = [
  { vehicle_id: 2, lat: 13.69, lng: -89.21, accuracy_m: 8, speed_mps: 4, recorded_at: '2026-12-23T14:00:00.000Z' },
]

function setup(result: Promise<unknown>) {
  mock.abortSignal.mockReturnValue(result)
  mock.insert.mockReturnValue({ abortSignal: mock.abortSignal })
  mock.from.mockReturnValue({ insert: mock.insert })
}

afterEach(() => vi.clearAllMocks())

it('inserta el lote en vehicle_trail sin pedir filas de vuelta', async () => {
  setup(Promise.resolve({ error: null }))
  expect(await sendTrailPoints(points)).toBe(true)
  expect(mock.from).toHaveBeenCalledWith('vehicle_trail')
  expect(mock.insert).toHaveBeenCalledWith(points)
})

it('devuelve false si la base rechaza el lote', async () => {
  setup(Promise.resolve({ error: { message: 'new row violates row-level security policy' } }))
  expect(await sendTrailPoints(points)).toBe(false)
})

it('devuelve false si no hay red', async () => {
  setup(Promise.reject(new TypeError('Failed to fetch')))
  expect(await sendTrailPoints(points)).toBe(false)
})

it('no llama a la base con un lote vacío', async () => {
  expect(await sendTrailPoints([])).toBe(true)
  expect(mock.from).not.toHaveBeenCalled()
})
