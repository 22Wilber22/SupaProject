// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DriverView, friendlyGpsError } from './DriverView'
import type { RouteRow } from '../types/transit'

const mock = vi.hoisted(() => ({ live: vi.fn(), trail: vi.fn(), update: vi.fn() }))
vi.mock('../lib/liveApi', () => ({ publishLivePosition: mock.live }))
vi.mock('../lib/trailApi', () => ({ sendTrailPoints: mock.trail }))
vi.mock('../lib/consentApi', () => ({ hasLocationConsent: async () => true }))
vi.mock('../lib/supabase', () => ({ supabase: {
  auth: {
    getSession: async () => ({ data: { session: { user: { id: 'one' } } } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    signOut: async () => ({}),
  },
  from: (table: string) => {
    if (table === 'drivers') {
      return { select: () => ({ abortSignal: () => ({
        maybeSingle: async () => ({ data: { user_id: 'one', display_name: 'Ana', vehicle_id: 2 }, error: null }),
      }) }) }
    }
    return { update: (patch: unknown) => ({ eq: (_col: string, id: number) => ({ select: () => ({
      single: () => mock.update(patch, id),
    }) }) }) }
  },
} }))

type Success = (pos: { coords: GeolocationCoordinates; timestamp: number }) => void
type Failure = (err: { code: number; message: string }) => void

const route: RouteRow = { id: 2, name: 'Ruta 102', direction: 'Hacia La Libertad', path: [[13.69, -89.20], [13.68, -89.24]] }
let container: HTMLDivElement
let root: Root
let onPosition: Success
let onError: Failure
const clearWatch = vi.fn()
const release = vi.fn(async () => {})
const requestLock = vi.fn(async () => ({ release }))

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers()
  vi.setSystemTime(Date.UTC(2026, 11, 23, 14, 0, 0))
  mock.live.mockResolvedValue(true)
  mock.trail.mockResolvedValue(true)
  mock.update.mockImplementation(async (patch: Record<string, unknown>, id: number) => ({
    data: { vehicle_id: id, lat: null, lng: null, source: 'gps', is_active: true, ...patch, updated_at: new Date().toISOString() },
    error: null,
  }))
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: {
      watchPosition: (ok: Success, fail: Failure) => { onPosition = ok; onError = fail; return 1 },
      clearWatch,
    },
  })
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: requestLock } })
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})
afterEach(() => { act(() => root.unmount()); container.remove(); vi.useRealTimers(); vi.clearAllMocks() })

const button = (text: string) => Array.from(container.querySelectorAll('button')).find(b => b.textContent?.trim() === text)!
const trailText = () => container.querySelector('[data-testid="trail-status"]')?.textContent

async function startGps() {
  await act(async () => {
    root.render(<DriverView routes={[route]} route={route} vehicle={{ id: 2, route_id: 2, public_label: 'Micro 2' }}
      vehicleStatus={null} onStatusSaved={() => {}} />)
  })
  await act(async () => button('Confirmar ruta').click())
  await act(async () => button('Compartir ubicación').click())
}

async function gpsFix(i: number, accuracy = 8) {
  await act(async () => {
    onPosition({
      coords: { latitude: 13.69 + i / 1e4, longitude: -89.21, accuracy, speed: 5 } as GeolocationCoordinates,
      timestamp: Date.now(),
    })
  })
  await act(async () => vi.advanceTimersByTime(3000))
}

it('guarda el trayecto por lotes mientras comparte con GPS', async () => {
  await startGps()
  for (let i = 0; i < 3; i++) await gpsFix(i)
  expect(mock.trail).not.toHaveBeenCalled()
  expect(trailText()).toBe('Trayecto: 0 puntos guardados · 3 por subir')

  await act(async () => vi.advanceTimersByTime(15000))
  expect(mock.trail).toHaveBeenCalledTimes(1)
  const sent = mock.trail.mock.calls[0][0]
  expect(sent).toHaveLength(3)
  expect(sent[0]).toEqual({
    vehicle_id: 2, lat: 13.69, lng: -89.21, accuracy_m: 8, speed_mps: 5,
    recorded_at: '2026-12-23T14:00:00.000Z',
  })
  expect(trailText()).toBe('Trayecto: 3 puntos guardados')
  // El aviso en vivo sigue saliendo igual.
  expect(mock.live).toHaveBeenCalledTimes(3)
})

it('ignora posiciones que llegan antes de 3 s', async () => {
  await startGps()
  await act(async () => {
    onPosition({ coords: { latitude: 13.69, longitude: -89.21 } as GeolocationCoordinates, timestamp: Date.now() })
    onPosition({ coords: { latitude: 13.70, longitude: -89.21 } as GeolocationCoordinates, timestamp: Date.now() })
  })
  expect(trailText()).toBe('Trayecto: 0 puntos guardados · 1 por subir')
})

it('si no hay red, los puntos esperan y se suben al volver', async () => {
  mock.trail.mockResolvedValue(false)
  await startGps()
  await gpsFix(1)
  await gpsFix(2)
  await act(async () => vi.advanceTimersByTime(15000))
  expect(trailText()).toBe('Trayecto: 0 puntos guardados · 2 por subir')

  mock.trail.mockResolvedValue(true)
  await act(async () => { window.dispatchEvent(new Event('online')) })
  expect(trailText()).toBe('Trayecto: 2 puntos guardados')
})

it('al detener sube lo pendiente y suelta la pantalla', async () => {
  await startGps()
  expect(requestLock).toHaveBeenCalledWith('screen')
  expect(container.textContent).toContain('La pantalla se queda encendida mientras compartís.')
  await gpsFix(1)
  await act(async () => button('Detener').click())
  expect(mock.trail).toHaveBeenCalledTimes(1)
  expect(release).toHaveBeenCalled()
  expect(clearWatch).toHaveBeenCalled()
})

it('un GPS sin señal o lento no apaga la transmisión', async () => {
  await startGps()
  await act(async () => onError({ code: 3, message: 'Timeout expired' }))
  expect(clearWatch).not.toHaveBeenCalled()
  expect(button('Compartiendo ubicación (GPS)...')).toBeTruthy()
  expect(container.textContent).toContain('Buscando señal de GPS')
  expect(container.textContent).not.toContain('Timeout expired')
})

it('sin permiso de ubicación se detiene y explica qué hacer', async () => {
  await startGps()
  await act(async () => onError({ code: 1, message: 'User denied Geolocation' }))
  expect(clearWatch).toHaveBeenCalled()
  expect(container.textContent).toContain('Sin permiso de ubicación')
  expect(container.textContent).not.toContain('User denied')
})

it('sin Wake Lock pide dejar la pantalla encendida', async () => {
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: undefined })
  await startGps()
  expect(container.textContent).toContain('Dejá la app abierta y la pantalla encendida mientras compartís.')
})

it('el simulador no guarda trayecto', async () => {
  await act(async () => {
    root.render(<DriverView routes={[route]} route={route} vehicle={{ id: 2, route_id: 2, public_label: 'Micro 2' }}
      vehicleStatus={null} onStatusSaved={() => {}} />)
  })
  await act(async () => button('Confirmar ruta').click())
  await act(async () => button('Auto').click())
  await act(async () => vi.advanceTimersByTime(20000))
  expect(mock.trail).not.toHaveBeenCalled()
  expect(trailText()).toBeUndefined()
})

it('friendlyGpsError solo detiene con el permiso negado', () => {
  expect(friendlyGpsError(1).stop).toBe(true)
  expect(friendlyGpsError(2).stop).toBe(false)
  expect(friendlyGpsError(3).stop).toBe(false)
})
