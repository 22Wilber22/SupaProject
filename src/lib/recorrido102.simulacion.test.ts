import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_BUS_SPEED_MPS,
  estimateArrival,
  formatEtaShort,
  getCumulativePathDistances,
  interpolatePointAtFraction,
  pickRelevantStop,
  projectPointOntoPath,
} from './transit'
import type { StopRow, VehicleStatusRow } from '../types/transit'

/**
 * Simula el micro recorriendo la ruta 102 de `supabase/seed-ruta-102.sql`
 * con latidos de GPS cada 5 s. Todo en memoria: no toca Supabase.
 */
const seed = readFileSync(resolve(process.cwd(), 'supabase/seed-ruta-102.sql'), 'utf8')
const PATH = JSON.parse(seed.match(/path = '(\[[\s\S]*?\])'::jsonb/)![1]) as [number, number][]
const STOPS: StopRow[] = [
  ...seed.matchAll(/\((\d+), 1, (\d+), '([^']+)', (-?[\d.]+),\s*(-?[\d.]+)\)/g),
].map(([, id, seq, name, lat, lng]) => ({
  id: Number(id), route_id: 1, seq: Number(seq), name, lat: Number(lat), lng: Number(lng),
}))
const stop = (name: string) => STOPS.find((s) => s.name === name)!

const START = Date.parse('2026-12-15T12:00:00Z')
const HEARTBEAT_SECONDS = 5
const TOTAL_METERS = getCumulativePathDistances(PATH).at(-1)!

function busAt(seconds: number, heartbeatAt = seconds): VehicleStatusRow {
  const position = interpolatePointAtFraction(PATH, (seconds * DEFAULT_BUS_SPEED_MPS) / TOTAL_METERS)
  return {
    vehicle_id: 1, lat: position.lat, lng: position.lng, source: 'sim', is_active: true,
    updated_at: new Date(START + heartbeatAt * 1000).toISOString(),
  }
}

function ride(target: StopRow) {
  const ticks = []
  for (let t = 0; t * DEFAULT_BUS_SPEED_MPS <= TOTAL_METERS; t += HEARTBEAT_SECONDS) {
    ticks.push(estimateArrival(PATH, STOPS, target, busAt(t), START + t * 1000))
  }
  return ticks
}

describe('simulación del recorrido de la ruta 102', () => {
  it('lee el trazado y las 8 paradas de la semilla', () => {
    expect(PATH.length).toBeGreaterThan(10)
    expect(STOPS.map((s) => s.seq)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    expect(TOTAL_METERS).toBeGreaterThan(5000)
    expect(TOTAL_METERS).toBeLessThan(8000)
  })

  it('cada parada queda a menos de 30 m del trazado y en orden de recorrido', () => {
    const progress = STOPS.map((s) => {
      const p = projectPointOntoPath(PATH, s.lat, s.lng)
      expect(p.distanceToPathMeters, s.name).toBeLessThan(30)
      return p.progressMeters
    })
    expect([...progress].sort((a, b) => a - b)).toEqual(progress)
  })

  it.each(STOPS.slice(1).map((s) => [s.name, s] as const))(
    'hacia %s: el ETA baja en vivo y pasa de en camino a llegando y a ya pasó',
    (_name, target) => {
      const ticks = ride(target)
      const order = ticks.map((e) => e.status).filter((s, i, all) => s !== all[i - 1])
      const expected = target.seq === STOPS.length ? ['en_route', 'arriving'] : ['en_route', 'arriving', 'passed']
      expect(order).toEqual(expected)

      const minutes = ticks.filter((e) => e.status === 'en_route').map((e) => e.etaMinutes!)
      for (let i = 1; i < minutes.length; i += 1) expect(minutes[i]).toBeLessThanOrEqual(minutes[i - 1])
      expect(formatEtaShort(ticks[0])).toMatch(/^En \d+ min$/)
    }
  )

  it('el ETA inicial coincide con la distancia sobre la ruta a 300 m/min', () => {
    const target = stop('La Ceiba de Guadalupe')
    const [first] = ride(target)
    const expected = Math.round(first.distanceMeters! / 300)
    expect(first.etaMinutes).toBe(Math.max(1, expected))
  })

  it('muestra solo la parada relevante: la más cercana al pasajero que el micro aún no pasó', () => {
    const passenger = { lat: 13.6936, lng: -89.2223 } // junto al Instituto Técnico Industrial
    const before = busAt(0)
    expect(pickRelevantStop(PATH, STOPS, { lat: before.lat!, lng: before.lng! }, passenger)?.name)
      .toBe('Instituto Técnico Industrial')

    const instituto = projectPointOntoPath(PATH, stop('Instituto Técnico Industrial').lat, stop('Instituto Técnico Industrial').lng)
    const after = busAt((instituto.progressMeters + 200) / DEFAULT_BUS_SPEED_MPS)
    expect(pickRelevantStop(PATH, STOPS, { lat: after.lat!, lng: after.lng! }, passenger)?.name)
      .toBe('Alameda Araujo y Bulevar Venezuela')
  })

  it('pasa a «Sin estimación» si no llega latido en más de 35 s y vuelve con el siguiente', () => {
    const target = stop('La Ceiba de Guadalupe')
    const lastBeat = busAt(60)
    expect(estimateArrival(PATH, STOPS, target, lastBeat, START + 95_000).status).toBe('en_route')
    const silent = estimateArrival(PATH, STOPS, target, lastBeat, START + 96_000)
    expect(silent.status).toBe('stale')
    expect(formatEtaShort(silent)).toBe('Sin estimación')
    expect(estimateArrival(PATH, STOPS, target, busAt(100), START + 100_000).status).toBe('en_route')
  })

  it('pasa a «Sin estimación» cuando el motorista detiene el envío', () => {
    const stopped = { ...busAt(60), is_active: false }
    const eta = estimateArrival(PATH, STOPS, stop('Terminal de Occidente'), stopped, START + 61_000)
    expect(eta.status).toBe('inactive')
    expect(formatEtaShort(eta)).toBe('Sin estimación')
  })
})
