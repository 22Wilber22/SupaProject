import { describe, expect, it } from 'vitest'
import { RUTAS_PRUEBA } from './rutasPrueba'
import { projectPointOntoPath } from '../lib/transit'

describe('rutas de prueba de San Salvador', () => {
  it('trae tres rutas en sus dos sentidos con ids que no chocan con Supabase', () => {
    expect(RUTAS_PRUEBA).toHaveLength(6)
    expect(new Set(RUTAS_PRUEBA.map((r) => r.name)).size).toBe(3)
    for (const route of RUTAS_PRUEBA) {
      expect(route.id).toBeGreaterThanOrEqual(9000)
      for (const stop of route.stops) {
        expect(stop.id).toBeGreaterThanOrEqual(900000)
        expect(stop.route_id).toBe(route.id)
      }
    }
    const stopIds = RUTAS_PRUEBA.flatMap((r) => r.stops.map((s) => s.id))
    expect(new Set(stopIds).size).toBe(stopIds.length)
  })

  it('cada parada cae sobre su trazado y en orden de recorrido', () => {
    for (const route of RUTAS_PRUEBA) {
      expect(route.stops.length).toBeGreaterThan(10)
      let lastProgress = -1
      route.stops.forEach((stop, index) => {
        expect(stop.seq).toBe(index + 1)
        const { progressMeters, distanceToPathMeters } = projectPointOntoPath(
          route.path,
          stop.lat,
          stop.lng
        )
        expect(distanceToPathMeters).toBeLessThan(35)
        expect(progressMeters).toBeGreaterThan(lastProgress)
        lastProgress = progressMeters
      })
    }
  })
})
