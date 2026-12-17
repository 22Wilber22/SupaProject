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
    vehicleStatus: null,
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
