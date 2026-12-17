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
const { resetGeocodeState } = await import('./lib/geocode')

function typeInto(input: HTMLInputElement, value: string) {
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  act(() => {
    setValue?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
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
    // La app recuerda la pantalla en history.state: cada prueba arranca de cero.
    window.history.replaceState(null, '', '/')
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
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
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

  it('busca en el mapa un lugar que no está en la ruta y arma el viaje sin guardarlo', async () => {
    resetGeocodeState()
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify([
            {
              place_id: 42,
              lat: '13.6987',
              lon: '-89.2054',
              display_name: 'Metrocentro, Boulevard de Los Héroes, San Salvador',
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
    )
    vi.stubGlobal('fetch', fetchMock)
    const setItem = vi.spyOn(Storage.prototype, 'setItem')

    clickButton(container, /Soy pasajero/)
    clickButton(container, 'Mapa')
    clickButton(container, /¿A dónde vas\?/)

    const input = container.querySelector<HTMLInputElement>('input[type="search"]')
    if (!input) throw new Error('No encontré el buscador')
    typeInto(input, 'Metrocentro')
    expect(container.textContent).toContain('No encontramos ese lugar en esta ruta')

    clickButton(container, /Buscar "Metrocentro" en el mapa/)
    expect(container.querySelector('[role="status"]')?.textContent).toContain('Buscando…')
    await flush()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(container.textContent).toContain('Búsqueda © OpenStreetMap')
    const option = container.querySelector<HTMLButtonElement>('[role="option"]')
    expect(option?.textContent).toContain('Metrocentro')
    expect(option?.textContent).toContain('Lugar')
    act(() => option?.click())

    expect(container.textContent).toContain('Bajá en Parada 6')
    expect(container.textContent).toContain('hasta Metrocentro')
    expect(setItem).not.toHaveBeenCalled()
  })

  it('Enter en el buscador también busca en el mapa y avisa si falla la red', async () => {
    resetGeocodeState()
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch')
      })
    )

    clickButton(container, /Soy pasajero/)
    clickButton(container, 'Mapa')
    clickButton(container, /¿A dónde vas\?/)

    const input = container.querySelector<HTMLInputElement>('input[type="search"]')
    if (!input) throw new Error('No encontré el buscador')
    typeInto(input, 'Plaza Mundo')
    act(() => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    await flush()

    expect(container.textContent).toContain('No pudimos buscar ahora. Probá de nuevo.')
  })

  it('si el destino queda junto a tu parada, dice que llegás caminando', () => {
    clickButton(container, /Soy pasajero/)
    clickButton(container, 'Mapa')
    clickButton(container, 'Lista de paradas')
    clickButton(container, /^6\s*Parada 6$/)
    clickButton(container, /¿A dónde vas\?/)
    const option = Array.from(container.querySelectorAll('[role="option"]')).find((el) =>
      el.textContent?.includes('Destino 1 cerca Parada 6')
    ) as HTMLButtonElement | undefined
    act(() => option?.click())

    const alert = container.querySelector('.alert--warn')
    expect(alert?.textContent).toContain('Llegás caminando')
    expect(alert?.textContent).toContain('caminando de Parada 6')
    expect(container.textContent).not.toContain('Sin combinación válida')
  })

  it('avisa que el lugar queda lejos de la ruta en vez de dar un plan falso', async () => {
    resetGeocodeState()
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify([
              { place_id: 7, lat: '13.6929', lon: '-89.2182', display_name: 'Lugar lejano, SS' },
              { place_id: 8, lat: '13.75', lon: '-89.30', display_name: 'Muy lejos, SS' },
            ]),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          )
      )
    )

    clickButton(container, /Soy pasajero/)
    clickButton(container, 'Mapa')
    clickButton(container, /¿A dónde vas\?/)
    const input = container.querySelector<HTMLInputElement>('input[type="search"]')
    if (!input) throw new Error('No encontré el buscador')
    typeInto(input, 'Muy lejos')
    clickButton(container, /Buscar "Muy lejos" en el mapa/)
    await flush()

    const option = Array.from(container.querySelectorAll<HTMLButtonElement>('[role="option"]')).find(
      (b) => b.textContent?.includes('Muy lejos')
    )
    act(() => option?.click())

    expect(container.textContent).toContain('Queda lejos de esta ruta')
    expect(container.textContent).toMatch(
      /Este lugar queda lejos de la ruta \(~\d+ m caminando desde la parada más cercana\)\./
    )
    expect(container.textContent).not.toContain('Bajá en')
  })
})
