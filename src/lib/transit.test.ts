import { describe, expect, it } from 'vitest'
import {
  estimateArrival,
  filterPlaces,
  formatEtaShort,
  formatNextBusLabel,
  formatRouteLabel,
  getSignalStatus,
  MAX_WALK_METERS,
  sanitizeVehicleStatus,
  interpolatePointAtFraction,
  normalizeSearchText,
  pickRelevantStop,
  planTripToDestination,
  slicePathBetween,
} from './transit'
import type { DestinationRow, StopRow, VehicleStatusRow } from '../types/transit'

const DEMO_PATH: [number, number][] = [
  [13.701, -89.24],
  [13.7005, -89.233],
  [13.7, -89.226],
  [13.6995, -89.219],
  [13.699, -89.212],
  [13.6985, -89.205],
]

const DEMO_STOPS: StopRow[] = DEMO_PATH.map(([lat, lng], i) => ({
  id: i + 1,
  route_id: 1,
  seq: i + 1,
  name: `Parada ${i + 1}`,
  lat,
  lng,
}))

const DEST_NEAR_STOP_6: DestinationRow = {
  id: 1,
  name: 'Destino 1 cerca Parada 6',
  lat: 13.6988,
  lng: -89.2055,
}

const DEST_NEAR_STOP_1: DestinationRow = {
  id: 2,
  name: 'Destino 2 cerca Parada 1',
  lat: 13.7012,
  lng: -89.2396,
}

const BASE_NOW = Date.parse('2026-12-10T18:00:00Z')

describe('getSignalStatus', () => {
  it('devuelve inactive si is_active es false o sin coordenadas', () => {
    const status: VehicleStatusRow = {
      vehicle_id: 1,
      lat: null,
      lng: null,
      source: 'gps',
      is_active: false,
      updated_at: '2026-12-10T17:59:55Z',
    }
    expect(getSignalStatus(status, BASE_NOW).state).toBe('inactive')
  })

  it('mantiene live hasta 35s (30s + 5s de margen) y pasa a stale a los 36s', () => {
    const at30s: VehicleStatusRow = {
      vehicle_id: 1,
      lat: 13.701,
      lng: -89.24,
      source: 'sim',
      is_active: true,
      updated_at: new Date(BASE_NOW - 30_000).toISOString(),
    }
    const at35s: VehicleStatusRow = {
      ...at30s,
      updated_at: new Date(BASE_NOW - 35_000).toISOString(),
    }
    const at36s: VehicleStatusRow = {
      ...at30s,
      updated_at: new Date(BASE_NOW - 36_000).toISOString(),
    }

    expect(getSignalStatus(at30s, BASE_NOW)).toEqual({ state: 'live', ageSeconds: 30 })
    expect(getSignalStatus(at35s, BASE_NOW)).toEqual({ state: 'live', ageSeconds: 35 })
    expect(getSignalStatus(at36s, BASE_NOW)).toEqual({ state: 'stale', ageSeconds: 36 })
  })
})

describe('estimateArrival', () => {
  it('calcula distancia y minutos cuando el micro viene antes de la parada', () => {
    const status: VehicleStatusRow = {
      vehicle_id: 1,
      lat: 13.701,
      lng: -89.24,
      source: 'sim',
      is_active: true,
      updated_at: new Date(BASE_NOW - 5_000).toISOString(),
    }
    const eta = estimateArrival(DEMO_PATH, DEMO_STOPS, DEMO_STOPS[3], status, BASE_NOW)
    expect(eta.status).toBe('en_route')
    expect(eta.distanceMeters).toBeGreaterThan(2000)
    expect(eta.etaMinutes).toBeGreaterThanOrEqual(5)
    expect(eta.stopsRemaining).toBe(3)
  })

  it('marca arriving cuando está dentro de 80m de la parada', () => {
    const status: VehicleStatusRow = {
      vehicle_id: 1,
      lat: 13.7005,
      lng: -89.2332,
      source: 'gps',
      is_active: true,
      updated_at: new Date(BASE_NOW - 2_000).toISOString(),
    }
    const eta = estimateArrival(DEMO_PATH, DEMO_STOPS, DEMO_STOPS[1], status, BASE_NOW)
    expect(eta.status).toBe('arriving')
    expect(eta.etaMinutes).toBe(0)
  })

  it('marca passed cuando el micro ya superó la parada en el sentido de la ruta', () => {
    const status: VehicleStatusRow = {
      vehicle_id: 1,
      lat: 13.699,
      lng: -89.212,
      source: 'sim',
      is_active: true,
      updated_at: new Date(BASE_NOW - 4_000).toISOString(),
    }
    const eta = estimateArrival(DEMO_PATH, DEMO_STOPS, DEMO_STOPS[1], status, BASE_NOW)
    expect(eta.status).toBe('passed')
  })

  it('marca stale cuando la señal supera los 35s', () => {
    const status: VehicleStatusRow = {
      vehicle_id: 1,
      lat: 13.7005,
      lng: -89.233,
      source: 'gps',
      is_active: true,
      updated_at: new Date(BASE_NOW - 40_000).toISOString(),
    }
    const eta = estimateArrival(DEMO_PATH, DEMO_STOPS, DEMO_STOPS[3], status, BASE_NOW)
    expect(eta.status).toBe('stale')
    expect(eta.etaMinutes).toBeNull()
  })
})

describe('interpolatePointAtFraction', () => {
  it('devuelve inicio, punto medio y final del trazado', () => {
    expect(interpolatePointAtFraction(DEMO_PATH, 0)).toEqual({ lat: 13.701, lng: -89.24 })
    const mid = interpolatePointAtFraction(DEMO_PATH, 0.5)
    expect(mid.lat).toBeCloseTo(13.69975, 4)
    expect(mid.lng).toBeCloseTo(-89.2225, 4)
    expect(interpolatePointAtFraction(DEMO_PATH, 1)).toEqual({ lat: 13.6985, lng: -89.205 })
  })
})

describe('planTripToDestination', () => {
  it('acepta Destino 1 (cerca de Parada 6) al subir en Parada 2 con texto en voseo', () => {
    const plan = planTripToDestination(DEMO_STOPS, DEMO_STOPS[1], DEST_NEAR_STOP_6)
    expect(plan.valid).toBe(true)
    expect(plan.alightingStop.seq).toBe(6)
    expect(plan.stopsCount).toBe(4)
    expect(plan.reason).toContain('Subí en Parada 2')
    expect(plan.reason).toContain('Bajá en Parada 6')
    expect(plan.reason.toLowerCase()).not.toContain('subite')
    expect(plan.reason.toLowerCase()).not.toContain('bajate')
  })

  it('rechaza Destino 2 (cerca de Parada 1) al subir en Parada 3 por sentido único', () => {
    const plan = planTripToDestination(DEMO_STOPS, DEMO_STOPS[2], DEST_NEAR_STOP_1)
    expect(plan.valid).toBe(false)
    expect(plan.alightingStop.seq).toBe(1)
    expect(plan.reason).toContain('Sin combinación válida en este sentido')
    expect(plan.failure).toBe('direction')
  })

  it('si el destino queda junto a la parada de subida, dice que se llega caminando', () => {
    const plan = planTripToDestination(DEMO_STOPS, DEMO_STOPS[0], DEST_NEAR_STOP_1)
    expect(plan.valid).toBe(false)
    expect(plan.failure).toBe('walk')
    expect(plan.walkMeters).toBeLessThanOrEqual(MAX_WALK_METERS)
    expect(plan.reason).toContain('caminando de Parada 1')
    expect(plan.reason).not.toContain('Sin combinación válida')
  })

  it('si el destino queda detrás pero a pocos pasos de la parada de subida, también dice caminando', () => {
    // A mitad de camino entre Parada 1 y Parada 2: la más cercana es la 1, pero subís en la 2.
    const between: DestinationRow = {
      id: -2,
      name: 'Entre paradas',
      lat: (DEMO_STOPS[0].lat + DEMO_STOPS[1].lat) / 2,
      lng: (DEMO_STOPS[0].lng * 0.6 + DEMO_STOPS[1].lng * 0.4),
    }
    const plan = planTripToDestination(DEMO_STOPS, DEMO_STOPS[1], between)
    expect(plan.valid).toBe(false)
    expect(plan.failure).toBe('walk')
    expect(plan.reason).toContain('caminando de Parada 2')
  })

  it('rechaza un lugar a más de 800 m de la parada más cercana y dice cuánto queda', () => {
    // ~1,1 km al norte de Parada 6
    const farPlace: DestinationRow = { id: -1, name: 'Lejos', lat: 13.7085, lng: -89.205 }
    const plan = planTripToDestination(DEMO_STOPS, DEMO_STOPS[0], farPlace)
    expect(plan.valid).toBe(false)
    expect(plan.walkMeters).toBeGreaterThan(MAX_WALK_METERS)
    expect(plan.reason).toBe(
      `Este lugar queda lejos de la ruta (~${plan.walkMeters} m caminando desde la parada más cercana).`
    )
  })

  it('acepta un lugar a menos de 800 m de la parada más cercana', () => {
    // ~550 m al norte de Parada 6
    const nearPlace: DestinationRow = { id: -2, name: 'Cerca', lat: 13.7035, lng: -89.205 }
    const plan = planTripToDestination(DEMO_STOPS, DEMO_STOPS[0], nearPlace)
    expect(plan.walkMeters).toBeLessThanOrEqual(MAX_WALK_METERS)
    expect(plan.valid).toBe(true)
    expect(plan.alightingStop.seq).toBe(6)
  })
})

describe('filterPlaces & formato compartido', () => {
  it('filtra destinos y paradas sin importar tildes ni mayúsculas', () => {
    expect(normalizeSearchText('  PARÁDA Única  ')).toBe('parada unica')
    const res = filterPlaces(
      [DEST_NEAR_STOP_6, DEST_NEAR_STOP_1],
      DEMO_STOPS,
      'PARÁDA 6'
    )
    expect(res.map((r) => `${r.kind}:${r.id}`)).toEqual([
      'destination:1',
      'stop:6',
    ])
    expect(filterPlaces([DEST_NEAR_STOP_6], DEMO_STOPS, 'inexistente')).toEqual([])
  })

  it('formatea ruta y ETA reutilizable para Inicio y Mapa', () => {
    expect(formatRouteLabel('Ruta demo')).toBe('Ruta demo')
    expect(formatRouteLabel('42')).toBe('Ruta 42')

    const eta = estimateArrival(
      DEMO_PATH,
      DEMO_STOPS,
      DEMO_STOPS[3],
      {
        vehicle_id: 1,
        lat: 13.701,
        lng: -89.24,
        source: 'sim',
        is_active: true,
        updated_at: new Date(BASE_NOW - 3_000).toISOString(),
      },
      BASE_NOW
    )
    expect(formatEtaShort(eta)).toMatch(/^En \d+ min$/)
    expect(formatNextBusLabel(eta)).toMatch(/^Próximo micro en \d+ min$/)
  })
})

describe('pickRelevantStop', () => {
  const busAtStop3 = { lat: 13.7, lng: -89.226 }

  it('sin micro ni ubicación devuelve la primera parada', () => {
    expect(pickRelevantStop(DEMO_PATH, DEMO_STOPS, null, null)?.seq).toBe(1)
  })

  it('sin ubicación devuelve la próxima parada del micro', () => {
    const bus = { lat: 13.7003, lng: -89.2295 } // entre 2 y 3
    expect(pickRelevantStop(DEMO_PATH, DEMO_STOPS, bus, null)?.seq).toBe(3)
  })

  it('con ubicación ignora paradas que el micro ya pasó', () => {
    const userNearStop1 = { lat: 13.701, lng: -89.2398 }
    expect(pickRelevantStop(DEMO_PATH, DEMO_STOPS, busAtStop3, userNearStop1)?.seq).toBe(3)
  })

  it('con ubicación devuelve la más cercana por delante del micro', () => {
    const userNearStop5 = { lat: 13.6992, lng: -89.2118 }
    expect(pickRelevantStop(DEMO_PATH, DEMO_STOPS, busAtStop3, userNearStop5)?.seq).toBe(5)
  })

  it('si el micro llegó al final, queda la última parada', () => {
    const busPastEnd = { lat: 13.698, lng: -89.198 }
    const user = { lat: 13.701, lng: -89.2398 }
    expect(pickRelevantStop(DEMO_PATH, DEMO_STOPS, busPastEnd, user)?.seq).toBe(6)
  })
})

describe('slicePathBetween', () => {
  it('devuelve solo el tramo entre las paradas 2 y 4', () => {
    const seg = slicePathBetween(DEMO_PATH, DEMO_STOPS[1], DEMO_STOPS[3])
    expect(seg[0][1]).toBeCloseTo(-89.233, 3)
    expect(seg[seg.length - 1][1]).toBeCloseTo(-89.219, 3)
    expect(seg.length).toBe(3)
  })
})

describe('sanitizeVehicleStatus', () => {
  const good = {
    vehicle_id: 1,
    lat: 13.7,
    lng: -89.22,
    source: 'gps',
    is_active: true,
    updated_at: '2026-12-17T12:00:00Z',
  }

  it('deja pasar una fila válida tal cual', () => {
    expect(sanitizeVehicleStatus(good)).toEqual(good)
  })

  it('descarta coordenadas fuera de rango, texto o NaN y deja el micro sin señal', () => {
    for (const bad of [
      { lat: 999, lng: -89.22 },
      { lat: '13.7', lng: -89.22 },
      { lat: Number.NaN, lng: -89.22 },
      { lat: 13.7, lng: Number.POSITIVE_INFINITY },
    ]) {
      const row = sanitizeVehicleStatus({ ...good, ...bad })
      expect(row?.lat).toBeNull()
      expect(row?.lng).toBeNull()
      expect(row?.is_active).toBe(false)
    }
  })

  it('no confía en una fecha inválida ni en un origen desconocido', () => {
    const row = sanitizeVehicleStatus({ ...good, updated_at: '<script>', source: 'otro' })
    expect(row?.is_active).toBe(false)
    expect(row?.source).toBe('gps')
    expect(Number.isFinite(Date.parse(row?.updated_at ?? ''))).toBe(true)
  })

  it('rechaza algo que no es una fila', () => {
    expect(sanitizeVehicleStatus(null)).toBeNull()
    expect(sanitizeVehicleStatus('hola')).toBeNull()
    expect(sanitizeVehicleStatus({ ...good, vehicle_id: '1' })).toBeNull()
  })
})
