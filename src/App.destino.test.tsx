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

const searchPlacesMock = vi.fn()
vi.mock('./lib/geocode', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./lib/geocode')>()),
  searchPlaces: (...args: unknown[]) => searchPlacesMock(...args),
}))

const { App } = await import('./App')

function typeInSearch(container: HTMLElement, value: string) {
  const input = container.querySelector<HTMLInputElement>('input[type="search"]')
  if (!input) throw new Error('No encontré el buscador')
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  act(() => {
    setter?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

async function flush() {
  await act(async () => {
    await Promise.resolve()
  })
}

function clickButton(container: HTMLElement, text: string | RegExp) {
  const btn = Array.from(container.querySelectorAll('button')).find((b) =>
    typeof text === 'string' ? b.textContent?.trim() === text : text.test(b.textContent ?? '')
  )
  if (!btn) throw new Error(`No encontré el botón ${String(text)}`)
  act(() => {
    btn.click()
  })
}

describe('destino del pasajero', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    act(() => {
      root.render(<App />)
    })
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  it('se mantiene al cambiar de pestaña y volver al Mapa', () => {
    clickButton(container, /Soy pasajero/)
    clickButton(container, 'Mapa')
    clickButton(container, /¿A dónde vas\?/)
    const option = container.querySelector<HTMLButtonElement>('[role="option"]')
    expect(option?.textContent).toContain('Destino 1 cerca Parada 6')
    act(() => option?.click())
    expect(container.textContent).toContain('Bajá en Parada 6')

    clickButton(container, 'Inicio')
    expect(container.textContent).not.toContain('Bajá en Parada 6')

    clickButton(container, 'Mapa')
    expect(container.textContent).toContain('Bajá en Parada 6')
    expect(container.textContent).toContain('Cambiar')
  })
  it('busca en el mapa un lugar que no está en la ruta y arma el viaje', async () => {
    searchPlacesMock.mockResolvedValueOnce([
      { kind: 'place', id: 501, name: 'Plaza cerca de Parada 6', lat: 13.6984, lng: -89.2048 },
    ])
    clickButton(container, /Soy pasajero/)
    clickButton(container, 'Mapa')
    clickButton(container, /¿A dónde vas\?/)
    typeInSearch(container, 'Plaza')
    expect(container.textContent).toContain('No encontramos ese lugar en esta ruta')

    clickButton(container, /Buscar «Plaza» en el mapa/)
    await flush()
    expect(searchPlacesMock).toHaveBeenCalledWith('Plaza', expect.any(AbortSignal))
    expect(container.textContent).toContain('Búsqueda © OpenStreetMap')

    const option = Array.from(
      container.querySelectorAll<HTMLButtonElement>('[role="option"]')
    ).find((b) => b.textContent?.includes('Plaza cerca de Parada 6'))
    expect(option?.textContent).toContain('Lugar')
    act(() => option?.click())
    expect(container.textContent).toContain('Bajá en Parada 6')
  })

  it('avisa si el lugar del mapa queda lejos de la ruta', async () => {
    searchPlacesMock.mockResolvedValueOnce([
      { kind: 'place', id: 777, name: 'El Tunco', lat: 13.4936, lng: -89.3836 },
    ])
    clickButton(container, /Soy pasajero/)
    clickButton(container, 'Mapa')
    clickButton(container, /¿A dónde vas\?/)
    typeInSearch(container, 'El Tunco')
    clickButton(container, /Buscar «El Tunco» en el mapa/)
    await flush()
    const option = Array.from(
      container.querySelectorAll<HTMLButtonElement>('[role="option"]')
    ).find((b) => b.textContent?.includes('El Tunco'))
    act(() => option?.click())
    expect(container.textContent).toContain('Este lugar queda lejos de la ruta')
    expect(container.textContent).not.toContain('Bajá en')
  })

  it('muestra un aviso si la búsqueda en el mapa falla', async () => {
    searchPlacesMock.mockRejectedValueOnce(new Error('sin red'))
    clickButton(container, /Soy pasajero/)
    clickButton(container, 'Mapa')
    clickButton(container, /¿A dónde vas\?/)
    typeInSearch(container, 'Metrocentro')
    clickButton(container, /Buscar «Metrocentro» en el mapa/)
    await flush()
    expect(container.textContent).toContain('No pudimos buscar ahora. Probá de nuevo.')
  })
})
