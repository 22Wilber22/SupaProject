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

async function goBack() {
  await act(async () => {
    window.history.back()
    await new Promise((resolve) => setTimeout(resolve, 20))
  })
}

function currentHeading(container: HTMLElement): string {
  return container.querySelector('h2')?.textContent?.trim() ?? ''
}

describe('botón atrás del navegador', () => {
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

  it('vuelve de Mapa a Favoritas y luego a elegir rol, sin salir de la app', async () => {
    act(() => root.render(<App />))
    clickButton(container, /Soy pasajero/)
    clickButton(container, 'Mapa')
    expect(currentHeading(container)).toBe('Mapa')

    await goBack()
    expect(currentHeading(container)).toBe('Favoritas')

    await goBack()
    expect(container.textContent).toContain('Soy pasajero')
    expect(container.textContent).toContain('Soy motorista')
  })

  it('tocar la pestaña en la que ya estás no agrega pasos al historial', async () => {
    act(() => root.render(<App />))
    clickButton(container, /Soy pasajero/)
    const before = window.history.length
    clickButton(container, 'Inicio')
    clickButton(container, 'Inicio')
    expect(window.history.length).toBe(before)
  })

  it('al recargar conserva la parada elegida y el destino', () => {
    act(() => root.render(<App />))
    clickButton(container, /Soy pasajero/)
    clickButton(container, 'Mapa')
    clickButton(container, 'Lista de paradas')
    clickButton(container, /^2\s*Parada 2$/)
    clickButton(container, /¿A dónde vas\?/)
    const option = Array.from(container.querySelectorAll('[role="option"]')).find((el) =>
      el.textContent?.includes('Destino 1 cerca Parada 6')
    ) as HTMLButtonElement | undefined
    act(() => option?.click())
    expect(container.textContent).toContain('Bajá en Parada 6')
    act(() => root.unmount())

    root = createRoot(container)
    act(() => root.render(<App />))
    expect(currentHeading(container)).toBe('Mapa')
    expect(container.querySelector('.eta-card__stop')?.textContent).toBe('Parada 2')
    expect(container.textContent).toContain('Destino 1 cerca Parada 6')
    expect(container.textContent).toContain('Bajá en Parada 6')
  })

  it('al recargar se queda en la pantalla en la que estaba', () => {
    act(() => root.render(<App />))
    clickButton(container, /Soy pasajero/)
    clickButton(container, 'Perfil')
    act(() => root.unmount())

    root = createRoot(container)
    act(() => root.render(<App />))
    expect(currentHeading(container)).toBe('Perfil')
  })
})
