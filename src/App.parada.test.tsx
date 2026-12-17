// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DestinationRow, RouteRow, StopRow } from './types/transit'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

const ROUTE: RouteRow = {
  id: 1,
  name: 'Ruta demo',
  direction: 'Hacia el centro',
  path: [
    [13.701, -89.24],
    [13.7005, -89.233],
    [13.7, -89.226],
    [13.6995, -89.219],
    [13.699, -89.212],
    [13.6985, -89.205],
  ],
}

const STOPS: StopRow[] = ROUTE.path.map(([lat, lng], i) => ({
  id: i + 1,
  route_id: 1,
  seq: i + 1,
  name: `Parada ${i + 1}`,
  lat,
  lng,
}))

const DESTINATIONS: DestinationRow[] = [
  { id: 1, name: 'Destino 1 cerca Parada 6', lat: 13.6987, lng: -89.2054 },
]

const bus = vi.hoisted(() => ({ status: null as null | Record<string, unknown> }))

vi.mock('./components/LazyTransitMap', () => ({
  LazyTransitMap: () => <div data-testid="map" />,
}))

vi.mock('./hooks/useTransitData', () => ({
  useTransitData: () => ({
    loading: false,
    error: null,
    realtimeState: 'subscribed',
    routes: [ROUTE],
    route: ROUTE,
    stops: STOPS,
    destinations: DESTINATIONS,
    vehicles: [{ id: 1, route_id: 1, public_label: 'Micro 1' }],
    vehicle: { id: 1, route_id: 1, public_label: 'Micro 1' },
    vehicleStatus: bus.status,
    nowMs: Date.parse('2026-12-15T12:00:00Z'),
    reload: () => {},
    applyLocalStatus: () => {},
  }),
}))

vi.mock('./hooks/useFavoritas', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./hooks/useFavoritas')>()),
  useFavoritas: () => ({
    favoritas: [],
    add: () => {},
    remove: () => {},
    isFav: () => false,
    registrarUso: () => {},
    clear: () => {},
  }),
}))

const { App } = await import('./App')

function clickButton(container: HTMLElement, text: string | RegExp) {
  const btn = Array.from(container.querySelectorAll('button')).find((b) =>
    typeof text === 'string' ? b.textContent?.trim() === text : text.test(b.textContent ?? '')
  )
  if (!btn) throw new Error(`No encontré el botón ${String(text)}`)
  act(() => {
    btn.click()
  })
}

function activeStopName(container: HTMLElement): string {
  return container.querySelector('.eta-card__stop')?.textContent?.trim() ?? ''
}

function stopMode(container: HTMLElement): string {
  return container.querySelector('.eta-card__mode')?.textContent ?? ''
}

describe('parada del pasajero', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    bus.status = null
    window.history.replaceState(null, '', '/')
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  it('«Volver a automática» se mantiene al cambiar de pestaña', () => {
    act(() => root.render(<App />))
    clickButton(container, /Soy pasajero/)
    clickButton(container, 'Mapa')
    clickButton(container, 'Lista de paradas')
    clickButton(container, /^5\s*Parada 5$/)
    expect(activeStopName(container)).toBe('Parada 5')

    clickButton(container, 'Volver a automática')
    expect(activeStopName(container)).toBe('Parada 1')

    clickButton(container, 'Inicio')
    clickButton(container, 'Mapa')
    expect(activeStopName(container)).toBe('Parada 1')
    expect(stopMode(container)).toContain('Próxima parada del micro')
    expect(container.textContent).not.toContain('Volver a automática')
  })

  it('la parada elegida de la lista sigue elegida al volver al Mapa', () => {
    act(() => root.render(<App />))
    clickButton(container, /Soy pasajero/)
    clickButton(container, 'Mapa')
    clickButton(container, 'Lista de paradas')
    clickButton(container, /^3\s*Parada 3$/)
    clickButton(container, 'Perfil')
    clickButton(container, 'Mapa')
    expect(activeStopName(container)).toBe('Parada 3')
    expect(stopMode(container)).toContain('Parada elegida por vos')
  })
})

function busAt(lat: number, lng: number) {
  return {
    vehicle_id: 1,
    lat,
    lng,
    source: 'gps',
    is_active: true,
    updated_at: '2026-12-15T12:00:00Z',
  }
}

describe('«Usar mi ubicación»', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    window.history.replaceState(null, '', '/')
    // El micro está en Parada 1 y el pasajero junto a Parada 3.
    bus.status = busAt(13.701, -89.24)
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: (ok: (pos: unknown) => void) =>
          ok({ coords: { latitude: 13.7001, longitude: -89.2262 } }),
      },
    })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    bus.status = null
  })

  it('no deja la parada fija: sigue la más cercana mientras el micro avanza', () => {
    act(() => root.render(<App />))
    clickButton(container, /Soy pasajero/)
    clickButton(container, 'Mapa')
    clickButton(container, /Usar mi ubicación/)

    expect(activeStopName(container)).toBe('Parada 3')
    expect(stopMode(container)).toContain('Tu parada más cercana')
    expect(container.textContent).not.toContain('Volver a automática')

    // El micro ya pasó Parada 3: la app propone la siguiente que todavía le sirve.
    bus.status = busAt(13.6995, -89.219)
    act(() => root.render(<App />))
    expect(activeStopName(container)).toBe('Parada 4')
  })
})
