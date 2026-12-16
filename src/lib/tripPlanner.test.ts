import { describe, expect, it } from 'vitest'
import { RUTAS_PRUEBA } from '../data/rutasPrueba'
import type { RouteRow, StopRow } from '../types/transit'
import {
  MAX_TRANSFER_WALK_METERS,
  planItineraries,
  BUS_WAIT_MINUTES,
  type BusLeg,
  type NetworkRoute,
} from './tripPlanner'

/** Ruta recta con paradas cada `step` grados (≈540 m con 0.005). */
function lineRoute(
  id: number,
  name: string,
  from: [number, number],
  to: [number, number],
  count: number
): NetworkRoute {
  const route: RouteRow = { id, name, direction: 'Ida', path: [from, to] }
  const stops: StopRow[] = Array.from({ length: count }, (_, i) => {
    const t = i / (count - 1)
    return {
      id: id * 100 + i + 1,
      route_id: id,
      seq: i + 1,
      name: `${name} parada ${i + 1}`,
      lat: from[0] + (to[0] - from[0]) * t,
      lng: from[1] + (to[1] - from[1]) * t,
    }
  })
  return { route, stops }
}

// A va de oeste a este; B sale cerca del final de A y va hacia el norte.
const routeA = lineRoute(1, 'Ruta A', [13.7, -89.24], [13.7, -89.2], 9)
const routeB = lineRoute(2, 'Ruta B', [13.7005, -89.2], [13.74, -89.2], 9)
const point = (name: string, lat: number, lng: number) => ({ name, lat, lng })
const buses = (legs: { kind: string }[]) => legs.filter((l): l is BusLeg => l.kind === 'bus')

describe('planItineraries', () => {
  it('arma un viaje directo con subida, bajada y caminatas', () => {
    const result = planItineraries(
      [routeA, routeB],
      point('Casa', 13.7005, -89.2399),
      point('Trabajo', 13.7004, -89.22)
    )
    expect(result.failure).toBeNull()
    const [best] = result.options
    expect(best.transfers).toBe(0)
    expect(best.legs.map((l) => l.kind)).toEqual(['walk', 'bus', 'walk'])
    const [bus] = buses(best.legs)
    expect(bus.route.name).toBe('Ruta A')
    expect(bus.board.seq).toBe(1)
    expect(bus.alight.seq).toBe(5)
    expect(bus.stopsCount).toBe(4)
  })

  it('combina dos rutas con un transbordo y la caminata entre paradas', () => {
    const result = planItineraries(
      [routeA, routeB],
      point('Casa', 13.7, -89.2399),
      point('Colegio', 13.7399, -89.2003)
    )
    const [best] = result.options
    expect(best.transfers).toBe(1)
    expect(best.legs.map((l) => l.kind)).toEqual(['walk', 'bus', 'walk', 'bus', 'walk'])
    const [first, second] = buses(best.legs)
    expect(first.route.name).toBe('Ruta A')
    expect(second.route.name).toBe('Ruta B')
    expect(best.legs[2].meters).toBeLessThanOrEqual(MAX_TRANSFER_WALK_METERS)
    const legMinutes = best.legs.reduce((sum, leg) => sum + leg.minutes, 0)
    expect(best.totalMinutes).toBe(legMinutes + 2 * BUS_WAIT_MINUTES)
  })

  it('no sube a una ruta en sentido contrario', () => {
    const result = planItineraries(
      [routeA],
      point('Casa', 13.7, -89.21),
      point('Atrás', 13.7, -89.235)
    )
    expect(result.options).toEqual([])
    expect(result.failure).toBe('no_connection')
  })

  it('dice si el problema es el punto de partida o el destino', () => {
    const far = point('Lejos', 13.6, -89.0)
    expect(planItineraries([routeA], far, point('Trabajo', 13.7, -89.22)).failure).toBe(
      'origin_far'
    )
    expect(planItineraries([routeA], point('Casa', 13.7, -89.24), far).failure).toBe(
      'destination_far'
    )
  })

  it('sugiere caminar cuando el destino queda cerca', () => {
    const [best] = planItineraries(
      [routeA],
      point('Casa', 13.7, -89.24),
      point('Tienda', 13.7, -89.2365)
    ).options
    expect(best.legs.map((l) => l.kind)).toEqual(['walk'])
  })

  it('no ofrece un transbordo más lento que un bus directo', () => {
    // C hace lo mismo que A + B en línea recta, sin transbordo.
    const routeC = lineRoute(3, 'Ruta C', [13.7, -89.24], [13.74, -89.2], 9)
    const { options } = planItineraries(
      [routeA, routeB, routeC],
      point('Casa', 13.7, -89.2399),
      point('Colegio', 13.7399, -89.2003)
    )
    expect(options[0].transfers).toBe(0)
    expect(options.every((o) => o.transfers === 0)).toBe(true)
  })

  it('con las rutas de prueba: de Santa Elena a La Sabana con transbordo de la 34B a la 42C', () => {
    const network = RUTAS_PRUEBA.map((r) => ({ route: r, stops: r.stops, test: true }))
    const santaElena = RUTAS_PRUEBA.find((r) => r.name === 'Ruta 34B' && r.direction === 'Hacia San Salvador')!
    const laSabana = RUTAS_PRUEBA.find((r) => r.name === 'Ruta 42C' && r.direction === 'Hacia La Sabana')!
    const origin = santaElena.stops[0]
    const destination = laSabana.stops[laSabana.stops.length - 1]

    const { options, failure } = planItineraries(network, origin, destination)
    expect(failure).toBeNull()
    const [best] = options
    expect(best.transfers).toBe(1)
    const [first, second] = buses(best.legs)
    expect(first.route.id).toBe(santaElena.id)
    expect(second.route.id).toBe(laSabana.id)
    expect(first.test && second.test).toBe(true)
  })
})
