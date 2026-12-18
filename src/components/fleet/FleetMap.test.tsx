// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { FleetMap, busMarkerElement, type FleetMapBus } from './FleetMap'
import type { RouteRow, StopRow } from '../../types/transit'

const XSS = '<img src=x onerror="window.__hackMapaFlota=1">'
const route: RouteRow = { id: 1, name: '102', direction: 'Ida', path: [[13.7, -89.24], [13.7, -89.2]] }
const stops: StopRow[] = [
  { id: 10, route_id: 1, seq: 1, name: XSS, lat: 13.7, lng: -89.24 },
  { id: 12, route_id: 1, seq: 2, name: 'Terminal este', lat: 13.7, lng: -89.2 },
]
function bus(id: number, state: FleetMapBus['state'], lat: number | null = 13.7): FleetMapBus {
  return {
    id,
    routeId: 1,
    label: XSS,
    driverName: XSS,
    state,
    status: { vehicle_id: id, lat, lng: -89.22, source: 'gps', is_active: state !== 'apagado', updated_at: new Date().toISOString() },
  }
}

let container: HTMLDivElement
let root: Root
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

it('la etiqueta del bus usa el número de unidad y el estado, sin HTML', () => {
  const el = busMarkerElement(bus(3, 'fuera_de_ruta'), true)
  expect(el.textContent).toBe('U-03')
  expect(el.className).toContain('fleet-bus--fuera_de_ruta')
  expect(el.className).toContain('fleet-bus--selected')
})

it('dibuja solo los buses que transmiten y avisa al tocarlos', async () => {
  const onSelect = vi.fn()
  await act(async () => {
    root.render(
      <FleetMap
        routes={[route]}
        stops={stops}
        buses={[bus(1, 'en_ruta'), bus(2, 'apagado'), bus(3, 'sin_senal', null)]}
        selectedId={null}
        onSelect={onSelect}
      />
    )
  })
  const markers = container.querySelectorAll('.fleet-bus')
  expect([...markers].map((m) => m.textContent)).toEqual(['U-01'])
  await act(async () => (markers[0].closest('.leaflet-marker-icon') as HTMLElement).click())
  expect(onSelect).toHaveBeenCalledWith(1)
  expect(container.querySelector('img[src="x"]')).toBeNull()
  expect((window as unknown as { __hackMapaFlota?: number }).__hackMapaFlota).toBeUndefined()
})
