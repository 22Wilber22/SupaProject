import { describe, expect, it } from 'vitest'
import {
  averageLoopMinutes,
  buildLegs,
  buildLoops,
  classifyBus,
  formatClock,
  headingStop,
  liveHeadline,
  loopsByBus,
  routeTerminals,
  startOfDaySalvadorMs,
  unitTag,
  type FleetTerminalEvent,
} from './fleet'
import { isFleetPath } from './fleetRoute'
import type { RouteRow, StopRow, VehicleStatusRow } from '../types/transit'

let nextId = 1
function ev(kind: 'llegada' | 'salida', stop: number, hhmm: string, bus = 1, driver: string | null = 'Ana'): FleetTerminalEvent {
  // Horas de El Salvador del 18-12-2026 (UTC-6).
  return {
    id: nextId++,
    vehicle_id: bus,
    stop_id: stop,
    kind,
    driver_name: driver,
    happened_at: `2026-12-18T${hhmm}:00-06:00`,
  }
}

const route: RouteRow = {
  id: 1,
  name: '102',
  direction: 'Ida',
  path: [
    [13.7, -89.24],
    [13.7, -89.2],
  ],
}
const stops: StopRow[] = [
  { id: 10, route_id: 1, seq: 1, name: 'Terminal oeste', lat: 13.7, lng: -89.24 },
  { id: 11, route_id: 1, seq: 2, name: 'Medio', lat: 13.7, lng: -89.22 },
  { id: 12, route_id: 1, seq: 3, name: 'Terminal este', lat: 13.7, lng: -89.2 },
  { id: 20, route_id: 2, seq: 1, name: 'Otra ruta', lat: 13.8, lng: -89.1 },
]
const NOW = Date.parse('2026-12-18T14:35:00-06:00')
function status(lat: number | null, lng: number | null, secondsAgo = 5, active = true): VehicleStatusRow {
  return {
    vehicle_id: 1,
    lat,
    lng,
    source: 'gps',
    is_active: active,
    updated_at: new Date(NOW - secondsAgo * 1000).toISOString(),
  }
}

describe('vueltas a partir de llegadas y salidas', () => {
  it('una ida y un regreso hacen una vuelta con su duración', () => {
    const legs = buildLegs([
      ev('llegada', 10, '05:00'),
      ev('salida', 10, '05:10'),
      ev('llegada', 12, '05:55'),
      ev('salida', 12, '06:00'),
      ev('llegada', 10, '06:46'),
    ])
    expect(legs).toHaveLength(2)
    const loops = buildLoops(legs)
    expect(loops).toHaveLength(1)
    expect(loops[0].minutes).toBe(96)
    expect(formatClock(loops[0].departedMs)).toMatch(/^5:10/)
    expect(loops[0].driverName).toBe('Ana')
  })

  it('una ida sin regreso todavía no cuenta como vuelta', () => {
    const legs = buildLegs([ev('salida', 10, '05:10'), ev('llegada', 12, '05:55')])
    expect(buildLoops(legs)).toEqual([])
  })

  it('salir y volver a la misma terminal sin llegar a la otra no es viaje', () => {
    expect(buildLegs([ev('salida', 10, '05:10'), ev('llegada', 10, '05:20')])).toEqual([])
  })

  it('ignora un viaje de más de 4 horas (GPS olvidado encendido)', () => {
    expect(buildLegs([ev('salida', 10, '05:00'), ev('llegada', 12, '10:00')])).toEqual([])
  })

  it('ordena los eventos aunque lleguen desordenados', () => {
    const loops = buildLoops(
      buildLegs([
        ev('llegada', 10, '06:46'),
        ev('salida', 12, '06:00'),
        ev('salida', 10, '05:10'),
        ev('llegada', 12, '05:55'),
      ])
    )
    expect(loops).toHaveLength(1)
  })

  it('cuenta las vueltas de cada bus por separado', () => {
    const events = [
      ev('salida', 10, '05:10', 1),
      ev('salida', 10, '05:20', 2),
      ev('llegada', 12, '05:55', 1),
      ev('llegada', 12, '06:05', 2),
      ev('salida', 12, '06:00', 1),
      ev('llegada', 10, '06:46', 1),
    ]
    const map = loopsByBus(events)
    expect(map.get(1)).toHaveLength(1)
    expect(map.get(2)).toHaveLength(0)
  })

  it('promedia la duración de las vueltas', () => {
    expect(averageLoopMinutes([])).toBeNull()
    const loops = buildLoops(
      buildLegs([
        ev('salida', 10, '05:00'),
        ev('llegada', 12, '05:45'),
        ev('salida', 12, '05:50'),
        ev('llegada', 10, '06:30'),
        ev('salida', 10, '06:40'),
        ev('llegada', 12, '07:30'),
        ev('salida', 12, '07:35'),
        ev('llegada', 10, '08:30'),
      ])
    )
    expect(loops.map((l) => l.minutes)).toEqual([90, 110])
    expect(averageLoopMinutes(loops)).toBe(100)
  })
})

describe('estado de cada bus', () => {
  it('sin señal activa es «apagado»', () => {
    expect(classifyBus(null, route, stops, NOW).state).toBe('apagado')
    expect(classifyBus(status(13.7, -89.22, 5, false), route, stops, NOW).state).toBe('apagado')
  })

  it('señal vieja es «sin señal»', () => {
    expect(classifyBus(status(13.7, -89.22, 120), route, stops, NOW).state).toBe('sin_senal')
  })

  it('lejos del trazado es «fuera del recorrido»', () => {
    const s = classifyBus(status(13.71, -89.22), route, stops, NOW)
    expect(s.state).toBe('fuera_de_ruta')
    expect(s.distanceToRouteMeters).toBeGreaterThan(1000)
  })

  it('junto a la primera o la última parada es «en terminal»', () => {
    const s = classifyBus(status(13.7, -89.2003), route, stops, NOW)
    expect(s.state).toBe('en_terminal')
    expect(s.nearStop?.name).toBe('Terminal este')
  })

  it('sobre el trazado es «en ruta» con la parada más cercana de su ruta', () => {
    const s = classifyBus(status(13.7001, -89.221), route, stops, NOW)
    expect(s.state).toBe('en_ruta')
    expect(s.nearStop?.name).toBe('Medio')
  })
})

describe('ayudas del panel', () => {
  it('el día empieza a medianoche de El Salvador', () => {
    expect(new Date(startOfDaySalvadorMs(NOW)).toISOString()).toBe('2026-12-18T06:00:00.000Z')
    // 11:30 p. m. del 17 en El Salvador ya es 18 en UTC, pero sigue siendo el 17 allá.
    const late = Date.parse('2026-12-17T23:30:00-06:00')
    expect(new Date(startOfDaySalvadorMs(late)).toISOString()).toBe('2026-12-17T06:00:00.000Z')
  })

  it('terminales: primera y última parada de la ruta', () => {
    expect(routeTerminals(stops, 1).map((s) => s.id)).toEqual([10, 12])
    expect(routeTerminals(stops, 2).map((s) => s.id)).toEqual([20])
    expect(routeTerminals(stops, 9)).toEqual([])
  })

  it('hacia dónde va: la otra terminal después de una salida', () => {
    const terminals = routeTerminals(stops, 1)
    expect(headingStop(ev('salida', 10, '05:10'), terminals)?.name).toBe('Terminal este')
    expect(headingStop(ev('llegada', 10, '05:10'), terminals)).toBeNull()
    expect(headingStop(undefined, terminals)).toBeNull()
  })

  it('titular del panel en vivo', () => {
    expect(liveHeadline([])).toBe('Tu empresa todavía no tiene buses asignados')
    expect(liveHeadline(['en_ruta', 'en_terminal'])).toBe('Los 2 buses van en ruta')
    expect(liveHeadline(['en_ruta', 'apagado', 'fuera_de_ruta'])).toBe('1 de 3 buses va en ruta')
    expect(liveHeadline(['en_ruta'])).toBe('Tu bus va en ruta')
  })

  it('etiqueta corta de unidad', () => {
    expect(unitTag(3)).toBe('U-03')
    expect(unitTag(102)).toBe('U-102')
  })

  it('solo /flota abre el panel de flota', () => {
    expect(isFleetPath('/flota')).toBe(true)
    expect(isFleetPath('/flota/')).toBe(true)
    expect(isFleetPath('/')).toBe(false)
    expect(isFleetPath('/flotas')).toBe(false)
    expect(isFleetPath('/x/flota')).toBe(false)
  })
})
