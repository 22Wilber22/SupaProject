import { describe, expect, it } from 'vitest'
import {
  ADMIN_LIMITS,
  addPathPoint,
  addStop,
  draftFromRoute,
  emptyDraft,
  friendlyAdminError,
  isAdminUrl,
  isDraftDirty,
  isPointInBounds,
  movePathPoint,
  nearestPointOnPath,
  removeLastPathPoint,
  removeStop,
  renameStop,
  shiftStop,
  sortStopsAlongPath,
  toSavePayload,
  validateDraft,
  type RouteDraft,
} from './adminRoutes'
import type { RouteRow, StopRow } from '../types/transit'

// Trazado recto oeste -> este (~3.8 km), como la ruta demo.
const PATH: [number, number][] = [
  [13.7, -89.24],
  [13.7, -89.205],
]

function draftWithPath(): RouteDraft {
  return { ...emptyDraft(), name: 'Ruta 1', direction: 'Ida', path: PATH.slice() }
}

describe('isAdminUrl', () => {
  it('solo con ?admin=1', () => {
    expect(isAdminUrl('?admin=1')).toBe(true)
    expect(isAdminUrl('?rutas=prueba&admin=1')).toBe(true)
    expect(isAdminUrl('')).toBe(false)
    expect(isAdminUrl('?admin=true')).toBe(false)
    expect(isAdminUrl('?admin=1%27%20or%201=1')).toBe(false)
  })
})

describe('isPointInBounds', () => {
  it('acepta San Salvador y rechaza fuera del país o valores raros', () => {
    expect(isPointInBounds(13.7, -89.2)).toBe(true)
    expect(isPointInBounds(0, 0)).toBe(false)
    expect(isPointInBounds(40.4, -3.7)).toBe(false)
    expect(isPointInBounds(Number.NaN, -89.2)).toBe(false)
    expect(isPointInBounds(13.7, Number.POSITIVE_INFINITY)).toBe(false)
  })
})

describe('trazado', () => {
  it('agrega, mueve y deshace puntos', () => {
    let d = emptyDraft()
    d = addPathPoint(d, 13.7, -89.24)
    d = addPathPoint(d, 13.7012345678, -89.2)
    expect(d.path).toEqual([
      [13.7, -89.24],
      [13.701235, -89.2],
    ])
    d = movePathPoint(d, 0, 13.71, -89.25)
    expect(d.path[0]).toEqual([13.71, -89.25])
    d = removeLastPathPoint(d)
    expect(d.path).toHaveLength(1)
  })

  it('ignora clics fuera del país o índices inválidos', () => {
    const d = draftWithPath()
    expect(addPathPoint(d, 0, 0)).toBe(d)
    expect(movePathPoint(d, 5, 13.7, -89.2)).toBe(d)
    expect(movePathPoint(d, 0, Number.NaN, -89.2)).toBe(d)
  })
})

describe('nearestPointOnPath', () => {
  it('pega el punto al trazado y mide el avance', () => {
    const near = nearestPointOnPath(PATH, 13.701, -89.22)!
    expect(near.lat).toBeCloseTo(13.7, 6)
    expect(near.lng).toBeCloseTo(-89.22, 6)
    expect(near.distanceMeters).toBeGreaterThan(100)
    expect(near.distanceMeters).toBeLessThan(120)
    expect(near.progressMeters).toBeGreaterThan(2000)
  })
})

describe('paradas', () => {
  it('se pegan al trazado y quedan en el orden del recorrido', () => {
    let d = draftWithPath()
    d = addStop(d, 13.7003, -89.21) // casi al final
    d = addStop(d, 13.6998, -89.235) // casi al inicio
    d = addStop(d, 13.7, -89.22) // en medio
    expect(d.stops.map((s) => s.lng)).toEqual([-89.235, -89.22, -89.21])
    expect(d.stops.every((s) => s.lat === 13.7)).toBe(true)
    expect(d.stops.every((s) => s.id === null)).toBe(true)
  })

  it('sin trazado van al final y sin pegarse', () => {
    let d = emptyDraft()
    d = addStop(d, 13.71, -89.2)
    expect(d.stops[0]).toMatchObject({ lat: 13.71, lng: -89.2, name: 'Parada 1' })
  })

  it('renombra, reordena, borra y reordena según el trazado', () => {
    let d = draftWithPath()
    d = addStop(d, 13.7, -89.235)
    d = addStop(d, 13.7, -89.21)
    d = renameStop(d, 0, 'Inicio')
    d = shiftStop(d, 0, 1)
    expect(d.stops.map((s) => s.name)).toEqual(['Parada 2', 'Inicio'])
    expect(shiftStop(d, 1, 1)).toBe(d)
    d = sortStopsAlongPath(d)
    expect(d.stops.map((s) => s.name)).toEqual(['Inicio', 'Parada 2'])
    d = removeStop(d, 0)
    expect(d.stops.map((s) => s.name)).toEqual(['Parada 2'])
  })

  it('corta nombres demasiado largos al escribir', () => {
    let d = addStop(draftWithPath(), 13.7, -89.22)
    d = renameStop(d, 0, 'x'.repeat(500))
    expect(d.stops[0].name).toHaveLength(ADMIN_LIMITS.nameMax)
  })
})

describe('validateDraft', () => {
  it('pide nombre, sentido y 2 puntos', () => {
    const { errors } = validateDraft(emptyDraft())
    expect(errors).toEqual([
      'Nombre de la ruta: falta escribirlo.',
      'Sentido: falta escribirlo.',
      'Trazado: marcá al menos 2 puntos en el mapa.',
    ])
  })

  it('un borrador correcto no tiene errores', () => {
    const d = addStop(draftWithPath(), 13.7, -89.22)
    expect(validateDraft(d)).toEqual({ errors: [], warnings: [] })
  })

  it('rechaza entradas raras', () => {
    const d: RouteDraft = {
      id: 1,
      name: '   ',
      direction: 'd'.repeat(81),
      path: [
        [13.7, -89.24],
        [Number.NaN, -89.2],
      ],
      stops: [
        { key: 'a', id: null, name: '', lat: 13.7, lng: -89.22 },
        { key: 'b', id: null, name: 'Madrid', lat: 40.4, lng: -3.7 },
      ],
    }
    expect(validateDraft(d).errors).toEqual([
      'Nombre de la ruta: falta escribirlo.',
      'Sentido: máximo 80 letras.',
      'Trazado: hay un punto fuera de El Salvador.',
      'Parada 1: falta escribirlo.',
      'Parada 2: está fuera de El Salvador.',
    ])
  })

  it('avisa (sin bloquear) si una parada queda lejos del trazado', () => {
    const d: RouteDraft = {
      ...draftWithPath(),
      stops: [{ key: 'a', id: null, name: 'Lejos', lat: 13.71, lng: -89.22 }],
    }
    const check = validateDraft(d)
    expect(check.errors).toEqual([])
    expect(check.warnings).toEqual([expect.stringMatching(/^Parada 1 \(«Lejos»\) está a \d+ m del trazado\.$/)])
  })
})

describe('toSavePayload', () => {
  it('manda solo los campos conocidos y sin espacios de más', () => {
    const route: RouteRow = { id: 7, name: ' Ruta 7 ', direction: 'Ida ', path: PATH }
    const stops: StopRow[] = [
      { id: 21, route_id: 7, seq: 2, name: 'B', lat: 13.7, lng: -89.21 },
      { id: 20, route_id: 7, seq: 1, name: " A'); drop table stops;-- ", lat: 13.7, lng: -89.23 },
      { id: 99, route_id: 8, seq: 1, name: 'Otra ruta', lat: 13.7, lng: -89.2 },
    ]
    const draft = draftFromRoute(route, stops)
    const extra = { ...draft, stops: draft.stops.map((s) => ({ ...s, hack: true })) }
    expect(toSavePayload(extra)).toEqual({
      p_route: { id: 7, name: 'Ruta 7', direction: 'Ida', path: PATH },
      p_stops: [
        { id: 20, name: "A'); drop table stops;--", lat: 13.7, lng: -89.23 },
        { id: 21, name: 'B', lat: 13.7, lng: -89.21 },
      ],
    })
  })

  it('detecta cambios sin guardar', () => {
    const saved = draftWithPath()
    expect(isDraftDirty(saved, saved)).toBe(false)
    expect(isDraftDirty(renameStop(addStop(saved, 13.7, -89.22), 0, 'X'), saved)).toBe(true)
    expect(isDraftDirty(saved, null)).toBe(true)
  })
})

describe('friendlyAdminError', () => {
  it('traduce los códigos conocidos', () => {
    expect(friendlyAdminError({ code: '42501', message: 'x' })).toBe(
      'Esta cuenta no tiene permiso de admin.'
    )
    expect(friendlyAdminError({ code: '22023', message: 'La ruta necesita un nombre' })).toBe(
      'La ruta necesita un nombre'
    )
    expect(friendlyAdminError({ code: 'PGRST202', message: 'x' })).toMatch(/admin-panel\.sql/)
    expect(friendlyAdminError({ message: 'TypeError: Failed to fetch' })).toBe(
      'Sin conexión. Probá de nuevo.'
    )
  })

  it('no muestra mensajes internos desconocidos', () => {
    expect(friendlyAdminError({ code: 'XX000', message: 'relation secreta' })).toBe(
      'No se pudo guardar. Probá de nuevo.'
    )
  })
})
