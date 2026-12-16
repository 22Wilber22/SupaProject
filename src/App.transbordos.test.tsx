// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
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

describe('viaje con transbordo usando las rutas de prueba', () => {
  let container: HTMLDivElement
  let root: Root

  function mount(url: string) {
    window.history.replaceState(null, '', url)
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    act(() => {
      root.render(<App />)
    })
  }

  async function searchDestination(text: string) {
    clickButton(container, /Soy pasajero/)
    clickButton(container, 'Mapa')
    await flush()
    clickButton(container, /¿A dónde vas\?/)
    const input = container.querySelector<HTMLInputElement>('input[type="search"]')
    if (!input) throw new Error('No encontré el buscador')
    typeInto(input, text)
  }

  /** Espera a que carguen las rutas de prueba (import dinámico). */
  async function waitForText(text: string) {
    for (let i = 0; i < 50 && !container.textContent?.includes(text); i += 1) {
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20))
      })
    }
  }

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    window.history.replaceState(null, '', '/')
  })

  it('con ?rutas=prueba encuentra paradas de otras rutas y arma el viaje paso a paso', async () => {
    mount('/?rutas=prueba')
    await searchDestination('Jardines de la Sabana')
    await waitForText('Jardines de la Sabana 2')

    const option = Array.from(container.querySelectorAll<HTMLButtonElement>('[role="option"]')).find(
      (b) => b.textContent?.includes('Jardines de la Sabana')
    )
    if (!option) throw new Error('No apareció la parada de prueba')
    act(() => option.click())

    const text = container.textContent ?? ''
    expect(text).toContain('DATOS DE PRUEBA')
    expect(text).toContain('CON 1 TRANSBORDO')
    expect(text).toContain('Tomá la Ruta demo · Hacia el centro')
    expect(text).toMatch(/Transbordo: caminá \d+ m hasta la parada de la Ruta 42C/)
    expect(text).toContain('Tomá la Ruta 42C · Hacia La Sabana')
    expect(text).toMatch(/Bajá en .*Jardines de la Sabana/)
    expect(text).toMatch(/~\d+ min a /)
  })

  it('sin el parámetro, la app sigue usando solo la ruta de Supabase', async () => {
    mount('/')
    await searchDestination('Jardines de la Sabana')
    await flush()

    expect(container.textContent).toContain('No encontramos ese lugar en esta ruta')
    expect(container.textContent).not.toContain('DATOS DE PRUEBA')
  })
})
