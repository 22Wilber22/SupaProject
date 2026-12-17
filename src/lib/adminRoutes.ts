import { haversineMeters } from './transit'
import type { RouteRow, StopRow } from '../types/transit'

/**
 * Lógica pura del panel admin: borrador de una ruta con sus paradas,
 * validación (misma que hace el servidor en supabase/admin-panel.sql)
 * y el paquete que se manda a la función admin_guardar_ruta.
 */

/** Topes compartidos con supabase/admin-panel.sql. Si cambian, cambiar los dos. */
export const ADMIN_LIMITS = {
  nameMax: 80,
  pathMax: 5000,
  stopsMax: 300,
  // El Salvador con margen.
  latMin: 13.0,
  latMax: 14.6,
  lngMin: -90.3,
  lngMax: -87.5,
} as const

/** Parada a más de esto del trazado se marca como aviso (no bloquea). */
export const STOP_FAR_FROM_PATH_METERS = 100

export interface StopDraft {
  /** Clave local para React; no se guarda. */
  key: string
  /** null = parada nueva. */
  id: number | null
  name: string
  lat: number
  lng: number
}

export interface RouteDraft {
  /** null = ruta nueva. */
  id: number | null
  name: string
  direction: string
  path: [number, number][]
  stops: StopDraft[]
}

let keyCounter = 0
function newKey(): string {
  keyCounter += 1
  return `n${keyCounter}`
}

export function emptyDraft(): RouteDraft {
  return { id: null, name: '', direction: '', path: [], stops: [] }
}

export function draftFromRoute(route: RouteRow, stops: StopRow[]): RouteDraft {
  return {
    id: route.id,
    name: route.name,
    direction: route.direction,
    path: route.path.map(([lat, lng]) => [lat, lng] as [number, number]),
    stops: stops
      .filter((s) => s.route_id === route.id)
      .sort((a, b) => a.seq - b.seq)
      .map((s) => ({ key: `s${s.id}`, id: s.id, name: s.name, lat: s.lat, lng: s.lng })),
  }
}

export function isPointInBounds(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= ADMIN_LIMITS.latMin &&
    lat <= ADMIN_LIMITS.latMax &&
    lng >= ADMIN_LIMITS.lngMin &&
    lng <= ADMIN_LIMITS.lngMax
  )
}

/** Redondeo a 6 decimales (~10 cm): suficiente y evita ruido en el JSON. */
function round6(n: number): number {
  return Math.round(n * 1e6) / 1e6
}

// ---------------------------------------------------------------------------
// Trazado
// ---------------------------------------------------------------------------

export function addPathPoint(draft: RouteDraft, lat: number, lng: number): RouteDraft {
  if (!isPointInBounds(lat, lng) || draft.path.length >= ADMIN_LIMITS.pathMax) return draft
  return { ...draft, path: [...draft.path, [round6(lat), round6(lng)]] }
}

export function movePathPoint(
  draft: RouteDraft,
  index: number,
  lat: number,
  lng: number
): RouteDraft {
  if (index < 0 || index >= draft.path.length || !isPointInBounds(lat, lng)) return draft
  const path = draft.path.slice()
  path[index] = [round6(lat), round6(lng)]
  return { ...draft, path }
}

export function removePathPoint(draft: RouteDraft, index: number): RouteDraft {
  if (index < 0 || index >= draft.path.length) return draft
  return { ...draft, path: draft.path.filter((_, i) => i !== index) }
}

export function removeLastPathPoint(draft: RouteDraft): RouteDraft {
  return removePathPoint(draft, draft.path.length - 1)
}

// ---------------------------------------------------------------------------
// Paradas
// ---------------------------------------------------------------------------

export interface PathProjection {
  lat: number
  lng: number
  progressMeters: number
  distanceMeters: number
}

/** Punto del trazado más cercano a (lat, lng) y cuánto avanza desde el inicio. */
export function nearestPointOnPath(
  path: [number, number][],
  lat: number,
  lng: number
): PathProjection | null {
  if (path.length === 0) return null
  if (path.length === 1) {
    return {
      lat: path[0][0],
      lng: path[0][1],
      progressMeters: 0,
      distanceMeters: haversineMeters(lat, lng, path[0][0], path[0][1]),
    }
  }
  const cosRef = Math.cos((lat * Math.PI) / 180)
  let best: PathProjection | null = null
  let walked = 0
  for (let i = 0; i < path.length - 1; i += 1) {
    const [aLat, aLng] = path[i]
    const [bLat, bLng] = path[i + 1]
    const dx = (bLng - aLng) * cosRef
    const dy = bLat - aLat
    const lenSq = dx * dx + dy * dy
    const tRaw = lenSq === 0 ? 0 : (((lng - aLng) * cosRef) * dx + (lat - aLat) * dy) / lenSq
    const t = Math.max(0, Math.min(1, tRaw))
    const pLat = aLat + (bLat - aLat) * t
    const pLng = aLng + (bLng - aLng) * t
    const segMeters = haversineMeters(aLat, aLng, bLat, bLng)
    const dist = haversineMeters(lat, lng, pLat, pLng)
    if (!best || dist < best.distanceMeters) {
      best = { lat: pLat, lng: pLng, progressMeters: walked + segMeters * t, distanceMeters: dist }
    }
    walked += segMeters
  }
  return best
}

function progressOf(path: [number, number][], lat: number, lng: number): number {
  return nearestPointOnPath(path, lat, lng)?.progressMeters ?? 0
}

/**
 * Agrega una parada donde se hizo clic. Si hay trazado, se pega a él y se
 * inserta en el orden en que el micro pasa; si no, va al final.
 */
export function addStop(draft: RouteDraft, lat: number, lng: number): RouteDraft {
  if (!isPointInBounds(lat, lng) || draft.stops.length >= ADMIN_LIMITS.stopsMax) return draft
  const snapped = draft.path.length >= 2 ? nearestPointOnPath(draft.path, lat, lng) : null
  const point = snapped ?? { lat, lng, progressMeters: 0, distanceMeters: 0 }
  const stop: StopDraft = {
    key: newKey(),
    id: null,
    name: `Parada ${draft.stops.length + 1}`,
    lat: round6(point.lat),
    lng: round6(point.lng),
  }
  if (!snapped) return { ...draft, stops: [...draft.stops, stop] }

  const insertAt = draft.stops.findIndex(
    (s) => progressOf(draft.path, s.lat, s.lng) > point.progressMeters
  )
  const stops = draft.stops.slice()
  stops.splice(insertAt === -1 ? stops.length : insertAt, 0, stop)
  return { ...draft, stops }
}

export function moveStopPoint(
  draft: RouteDraft,
  index: number,
  lat: number,
  lng: number
): RouteDraft {
  if (index < 0 || index >= draft.stops.length || !isPointInBounds(lat, lng)) return draft
  const stops = draft.stops.slice()
  stops[index] = { ...stops[index], lat: round6(lat), lng: round6(lng) }
  return { ...draft, stops }
}

export function renameStop(draft: RouteDraft, index: number, name: string): RouteDraft {
  if (index < 0 || index >= draft.stops.length) return draft
  const stops = draft.stops.slice()
  stops[index] = { ...stops[index], name: name.slice(0, ADMIN_LIMITS.nameMax) }
  return { ...draft, stops }
}

/** Sube (-1) o baja (+1) una parada en el orden. */
export function shiftStop(draft: RouteDraft, index: number, delta: -1 | 1): RouteDraft {
  const target = index + delta
  if (index < 0 || index >= draft.stops.length || target < 0 || target >= draft.stops.length) {
    return draft
  }
  const stops = draft.stops.slice()
  ;[stops[index], stops[target]] = [stops[target], stops[index]]
  return { ...draft, stops }
}

export function removeStop(draft: RouteDraft, index: number): RouteDraft {
  if (index < 0 || index >= draft.stops.length) return draft
  return { ...draft, stops: draft.stops.filter((_, i) => i !== index) }
}

/** Ordena las paradas según por dónde pasa el micro en el trazado. */
export function sortStopsAlongPath(draft: RouteDraft): RouteDraft {
  if (draft.path.length < 2) return draft
  const withProgress = draft.stops.map((s, i) => ({
    s,
    i,
    p: progressOf(draft.path, s.lat, s.lng),
  }))
  withProgress.sort((a, b) => a.p - b.p || a.i - b.i)
  return { ...draft, stops: withProgress.map((x) => x.s) }
}

// ---------------------------------------------------------------------------
// Validación y guardado
// ---------------------------------------------------------------------------

export interface DraftCheck {
  /** Impiden guardar. */
  errors: string[]
  /** Solo avisan. */
  warnings: string[]
}

function checkName(label: string, value: string, errors: string[]) {
  const clean = value.trim()
  if (clean.length === 0) errors.push(`${label}: falta escribirlo.`)
  else if (clean.length > ADMIN_LIMITS.nameMax) {
    errors.push(`${label}: máximo ${ADMIN_LIMITS.nameMax} letras.`)
  }
}

export function validateDraft(draft: RouteDraft): DraftCheck {
  const errors: string[] = []
  const warnings: string[] = []

  checkName('Nombre de la ruta', draft.name, errors)
  checkName('Sentido', draft.direction, errors)

  if (draft.path.length < 2) errors.push('Trazado: marcá al menos 2 puntos en el mapa.')
  if (draft.path.length > ADMIN_LIMITS.pathMax) {
    errors.push(`Trazado: máximo ${ADMIN_LIMITS.pathMax} puntos.`)
  }
  if (draft.path.some(([lat, lng]) => !isPointInBounds(lat, lng))) {
    errors.push('Trazado: hay un punto fuera de El Salvador.')
  }

  if (draft.stops.length > ADMIN_LIMITS.stopsMax) {
    errors.push(`Paradas: máximo ${ADMIN_LIMITS.stopsMax}.`)
  }
  draft.stops.forEach((s, i) => {
    checkName(`Parada ${i + 1}`, s.name, errors)
    if (!isPointInBounds(s.lat, s.lng)) errors.push(`Parada ${i + 1}: está fuera de El Salvador.`)
    else if (draft.path.length >= 2) {
      const near = nearestPointOnPath(draft.path, s.lat, s.lng)
      if (near && near.distanceMeters > STOP_FAR_FROM_PATH_METERS) {
        warnings.push(
          `Parada ${i + 1} («${s.name.trim()}») está a ${Math.round(near.distanceMeters)} m del trazado.`
        )
      }
    }
  })

  if (draft.stops.length === 0) warnings.push('La ruta no tiene paradas todavía.')

  return { errors, warnings }
}

export interface SaveRoutePayload {
  p_route: {
    id: number | null
    name: string
    direction: string
    path: [number, number][]
  }
  p_stops: { id: number | null; name: string; lat: number; lng: number }[]
}

/** Arma los parámetros de admin_guardar_ruta. Solo campos conocidos, nada más. */
export function toSavePayload(draft: RouteDraft): SaveRoutePayload {
  return {
    p_route: {
      id: draft.id,
      name: draft.name.trim(),
      direction: draft.direction.trim(),
      path: draft.path.map(([lat, lng]) => [lat, lng]),
    },
    p_stops: draft.stops.map((s) => ({
      id: s.id,
      name: s.name.trim(),
      lat: s.lat,
      lng: s.lng,
    })),
  }
}

/** ¿El borrador cambió respecto a lo guardado? */
export function isDraftDirty(draft: RouteDraft, saved: RouteDraft | null): boolean {
  if (!saved) return true
  return JSON.stringify(toSavePayload(draft)) !== JSON.stringify(toSavePayload(saved))
}

/** Mensaje en español para un error de Supabase al guardar o borrar. */
export function friendlyAdminError(error: { code?: string; message?: string } | null): string {
  if (!error) return 'Algo salió mal. Probá de nuevo.'
  const message = error.message ?? ''
  switch (error.code) {
    case '42501':
      return 'Esta cuenta no tiene permiso de admin.'
    case '22023':
    case 'P0002':
      // Mensajes escritos por nosotros en admin-panel.sql, ya en español.
      return message
    case '23503':
      return 'No se puede borrar: la ruta tiene micros asignados.'
    case 'PGRST202':
    case '42883':
      return 'Falta aplicar supabase/admin-panel.sql en Supabase.'
    default:
      if (/fetch|network/i.test(message)) return 'Sin conexión. Probá de nuevo.'
      return 'No se pudo guardar. Probá de nuevo.'
  }
}

/** El panel se abre con `?admin=1`. Es solo la puerta de la vista: el permiso real lo da Supabase. */
export function isAdminUrl(search: string): boolean {
  return new URLSearchParams(search).get('admin') === '1'
}
