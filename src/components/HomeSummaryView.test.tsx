// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  FavoritaItem,
  RouteRow,
  StopRow,
  VehicleRow,
  VehicleStatusRow,
} from '../types/transit'
import { HomeSummaryView } from './HomeSummaryView'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

vi.mock('./LazyTransitMap', () => ({
  LazyTransitMap: () => <div data-testid="mini-map" />,
}))

const NOW_MS = Date.parse('2026-12-11T06:00:00Z')

const DEMO_ROUTE: RouteRow = {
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

const DEMO_STOPS: StopRow[] = DEMO_ROUTE.path.map(([lat, lng], i) => ({
  id: i + 1,
  route_id: 1,
  seq: i + 1,
  name: `Parada ${i + 1}`,
  lat,
  lng,
}))

const DEMO_VEHICLE: VehicleRow = {
  id: 1,
  route_id: 1,
  public_label: 'Micro 1',
}

const FAVORITAS: FavoritaItem[] = [
  { stop_id: 5, route_id: 1, added_at: '2026-12-10T18:00:00Z', uses: 4 },
  { stop_id: 3, route_id: 1, added_at: '2026-12-10T18:05:00Z', uses: 1 },
]

describe('HomeSummaryView caducidad de señal en Inicio', () => {
  let container: HTMLDivElement
  let root: Root | null = null

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    container = document.createElement('div')
    document.body.appendChild(container)
  })

  afterEach(() => {
    if (root) {
      act(() => {
        root?.unmount()
      })
      root = null
    }
    container.remove()
  })

  function renderHome(status: VehicleStatusRow | null) {
    root = createRoot(container)
    act(() => {
      root!.render(
        <HomeSummaryView
          route={DEMO_ROUTE}
          stops={DEMO_STOPS}
          vehicle={DEMO_VEHICLE}
          vehicleStatus={status}
          nowMs={NOW_MS}
          favoritas={FAVORITAS}
          onOpenFavorite={() => {}}
          onGoToMap={() => {}}
        />
      )
    })
  }

  it('muestra ETA en vivo a los 35 s (dentro de límite 30 s + 5 s margen)', () => {
    renderHome({
      vehicle_id: 1,
      lat: 13.701,
      lng: -89.24,
      source: 'sim',
      is_active: true,
      updated_at: new Date(NOW_MS - 35_000).toISOString(),
    })

    const hero = container.querySelector('.fav-hero-card')?.textContent ?? ''
    const secondary = container.querySelector('.fav-row-card')?.textContent ?? ''

    expect(hero).toContain('Ruta demo · Parada 5 · En ')
    expect(hero).toContain('Datos simulados')
    expect(secondary).toContain('Próximo micro en ')
  })

  it('muestra "Sin estimación" en Inicio al pasar de 35 s sin señal (36 s)', () => {
    renderHome({
      vehicle_id: 1,
      lat: 13.701,
      lng: -89.24,
      source: 'sim',
      is_active: true,
      updated_at: new Date(NOW_MS - 36_000).toISOString(),
    })

    const hero = container.querySelector('.fav-hero-card')?.textContent ?? ''
    const secondary = container.querySelector('.fav-row-card')?.textContent ?? ''

    expect(hero).toContain('Ruta demo · Parada 5 · Sin estimación')
    expect(hero).not.toContain('Datos simulados')
    expect(secondary).toContain('Sin estimación')
  })

  it('muestra "Sin estimación" cuando el motorista detuvo el servicio (is_active = false)', () => {
    renderHome({
      vehicle_id: 1,
      lat: 13.701,
      lng: -89.24,
      source: 'gps',
      is_active: false,
      updated_at: new Date(NOW_MS - 2_000).toISOString(),
    })

    const hero = container.querySelector('.fav-hero-card')?.textContent ?? ''
    const secondary = container.querySelector('.fav-row-card')?.textContent ?? ''

    expect(hero).toContain('Sin estimación')
    expect(secondary).toContain('Sin estimación')
  })
})
