import type {
  DestinationRow,
  EtaEstimate,
  PlaceSearchResult,
  SignalStatus,
  StopRow,
  TripPlan,
  VehicleStatusRow,
} from '../types/transit'

export const STALE_THRESHOLD_SECONDS = 30
export const STALE_GRACE_SECONDS = 5
export const STALE_EFFECTIVE_SECONDS = STALE_THRESHOLD_SECONDS + STALE_GRACE_SECONDS
export const ARRIVAL_RADIUS_METERS = 80
export const PASSED_TOLERANCE_METERS = 60
// shortcut: velocidad urbana fija de 18 km/h (5 m/s), calibrar con historial real cuando exista
export const DEFAULT_BUS_SPEED_MPS = 5

// shortcut: caminata máxima aceptable desde la parada de bajada (supuesto del plan MVP)
export const MAX_WALK_METERS = 800

const EARTH_RADIUS_METERS = 6371000

const toRadians = (deg: number): number => (deg * Math.PI) / 180

/** Distancia geodésica aproximada en metros entre dos coordenadas WGS84. */
export function haversineMeters(
  aLat: number,
  aLng: number,
  bLat: number,
  bLng: number
): number {
  const dLat = toRadians(bLat - aLat)
  const dLng = toRadians(bLng - aLng)
  const sinLat = Math.sin(dLat / 2)
  const sinLng = Math.sin(dLng / 2)
  const h =
    sinLat * sinLat +
    Math.cos(toRadians(aLat)) * Math.cos(toRadians(bLat)) * sinLng * sinLng
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** Distancias acumuladas en metros desde el inicio del trazado para cada vértice. */
export function getCumulativePathDistances(path: [number, number][]): number[] {
  if (path.length === 0) return []
  const cumulative = [0]
  for (let i = 1; i < path.length; i += 1) {
    const seg = haversineMeters(path[i - 1][0], path[i - 1][1], path[i][0], path[i][1])
    cumulative.push(cumulative[i - 1] + seg)
  }
  return cumulative
}

/** Proyecta un punto sobre los segmentos de la ruta usando proyección equirectangular local. */
export function projectPointOntoPath(
  path: [number, number][],
  lat: number,
  lng: number
): { progressMeters: number; distanceToPathMeters: number } {
  if (path.length === 0) {
    return { progressMeters: 0, distanceToPathMeters: Infinity }
  }
  if (path.length === 1) {
    return {
      progressMeters: 0,
      distanceToPathMeters: haversineMeters(lat, lng, path[0][0], path[0][1]),
    }
  }

  const cumulative = getCumulativePathDistances(path)
  const cosRef = Math.cos(toRadians(lat))
  const toXY = (pLat: number, pLng: number) => ({
    x: pLng * cosRef,
    y: pLat,
  })
  const p = toXY(lat, lng)

  let bestDistance = Infinity
  let bestProgress = 0

  for (let i = 0; i < path.length - 1; i += 1) {
    const a = toXY(path[i][0], path[i][1])
    const b = toXY(path[i + 1][0], path[i + 1][1])
    const dx = b.x - a.x
    const dy = b.y - a.y
    const lenSq = dx * dx + dy * dy
    const tRaw = lenSq === 0 ? 0 : ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq
    const t = Math.max(0, Math.min(1, tRaw))

    const projLat = path[i][0] + (path[i + 1][0] - path[i][0]) * t
    const projLng = path[i][1] + (path[i + 1][1] - path[i][1]) * t
    const dist = haversineMeters(lat, lng, projLat, projLng)

    if (dist < bestDistance) {
      bestDistance = dist
      const segMeters = cumulative[i + 1] - cumulative[i]
      bestProgress = cumulative[i] + segMeters * t
    }
  }

  return { progressMeters: bestProgress, distanceToPathMeters: bestDistance }
}

/** Determina si la señal del micro está activa, caducada (>35s) o inactiva. */
export function getSignalStatus(
  status: VehicleStatusRow | null,
  nowMs: number
): { state: SignalStatus; ageSeconds: number } {
  if (!status || !status.is_active || status.lat == null || status.lng == null) {
    const fallbackAge = status
      ? Math.max(0, Math.floor((nowMs - Date.parse(status.updated_at)) / 1000))
      : 0
    return { state: 'inactive', ageSeconds: Number.isFinite(fallbackAge) ? fallbackAge : 0 }
  }

  const updatedMs = Date.parse(status.updated_at)
  const ageSeconds = Number.isFinite(updatedMs)
    ? Math.max(0, Math.floor((nowMs - updatedMs) / 1000))
    : STALE_EFFECTIVE_SECONDS + 1

  return {
    state: ageSeconds > STALE_EFFECTIVE_SECONDS ? 'stale' : 'live',
    ageSeconds,
  }
}

/** Estima distancia y tiempo restante del micro hacia una parada seleccionada. */
export function estimateArrival(
  path: [number, number][],
  stops: StopRow[],
  targetStop: StopRow | null,
  status: VehicleStatusRow | null,
  nowMs: number
): EtaEstimate {
  const signal = getSignalStatus(status, nowMs)
  if (!targetStop || signal.state === 'inactive' || status?.lat == null || status?.lng == null) {
    return {
      status: 'inactive',
      signalState: 'inactive',
      ageSeconds: signal.ageSeconds,
      distanceMeters: null,
      etaMinutes: null,
      stopsRemaining: null,
    }
  }

  if (signal.state === 'stale') {
    return {
      status: 'stale',
      signalState: 'stale',
      ageSeconds: signal.ageSeconds,
      distanceMeters: null,
      etaMinutes: null,
      stopsRemaining: null,
    }
  }

  const directMeters = haversineMeters(status.lat, status.lng, targetStop.lat, targetStop.lng)
  const busProgress = projectPointOntoPath(path, status.lat, status.lng).progressMeters
  const stopProgress = projectPointOntoPath(path, targetStop.lat, targetStop.lng).progressMeters

  if (directMeters <= ARRIVAL_RADIUS_METERS) {
    return {
      status: 'arriving',
      signalState: 'live',
      ageSeconds: signal.ageSeconds,
      distanceMeters: Math.round(directMeters),
      etaMinutes: 0,
      stopsRemaining: 0,
    }
  }

  if (busProgress > stopProgress + PASSED_TOLERANCE_METERS) {
    return {
      status: 'passed',
      signalState: 'live',
      ageSeconds: signal.ageSeconds,
      distanceMeters: null,
      etaMinutes: null,
      stopsRemaining: null,
    }
  }

  const remainingMeters = Math.max(0, Math.round(stopProgress - busProgress))
  const stopsRemaining = stops.filter((s) => {
    const p = projectPointOntoPath(path, s.lat, s.lng).progressMeters
    return p > busProgress + 20 && s.seq <= targetStop.seq
  }).length

  return {
    status: 'en_route',
    signalState: 'live',
    ageSeconds: signal.ageSeconds,
    distanceMeters: remainingMeters,
    etaMinutes: Math.max(1, Math.round(remainingMeters / DEFAULT_BUS_SPEED_MPS / 60)),
    stopsRemaining,
  }
}

/** Interpola una posición sobre el trazado dado un avance normalizado [0..1]. */
export function interpolatePointAtFraction(
  path: [number, number][],
  fraction: number
): { lat: number; lng: number } {
  if (path.length === 0) return { lat: 13.7, lng: -89.22 }
  if (path.length === 1) return { lat: path[0][0], lng: path[0][1] }

  const clamped = Math.max(0, Math.min(1, fraction))
  const cumulative = getCumulativePathDistances(path)
  const total = cumulative[cumulative.length - 1]
  if (total === 0) return { lat: path[0][0], lng: path[0][1] }

  const target = total * clamped
  for (let i = 0; i < cumulative.length - 1; i += 1) {
    if (target <= cumulative[i + 1] || i === cumulative.length - 2) {
      const segLen = cumulative[i + 1] - cumulative[i]
      const t = segLen === 0 ? 0 : (target - cumulative[i]) / segLen
      return {
        lat: path[i][0] + (path[i + 1][0] - path[i][0]) * t,
        lng: path[i][1] + (path[i + 1][1] - path[i][1]) * t,
      }
    }
  }

  const last = path[path.length - 1]
  return { lat: last[0], lng: last[1] }
}

/** Encuentra la parada más cercana a unas coordenadas (uso en memoria, sin persistir). */
export function findNearestStop(
  stops: StopRow[],
  lat: number,
  lng: number
): { stop: StopRow; distanceMeters: number } | null {
  if (stops.length === 0) return null
  let bestStop = stops[0]
  let bestDist = haversineMeters(lat, lng, bestStop.lat, bestStop.lng)

  for (let i = 1; i < stops.length; i += 1) {
    const dist = haversineMeters(lat, lng, stops[i].lat, stops[i].lng)
    if (dist < bestDist) {
      bestDist = dist
      bestStop = stops[i]
    }
  }

  return { stop: bestStop, distanceMeters: Math.round(bestDist) }
}

/** Valida si la ruta de sentido único lleva desde la parada de subida hasta el destino elegido. */
export function planTripToDestination(
  stops: StopRow[],
  boardingStop: StopRow,
  destination: DestinationRow
): TripPlan {
  const nearest = findNearestStop(stops, destination.lat, destination.lng)
  if (!nearest) {
    return {
      valid: false,
      boardingStop,
      alightingStop: boardingStop,
      destination,
      walkMeters: 0,
      stopsCount: 0,
      reason: 'No hay paradas disponibles en esta ruta.',
    }
  }

  const { stop: alightingStop, distanceMeters: walkMeters } = nearest
  if (walkMeters > MAX_WALK_METERS) {
    return {
      valid: false,
      boardingStop,
      alightingStop,
      destination,
      walkMeters,
      stopsCount: 0,
      reason: `Este lugar queda lejos de la ruta (~${walkMeters} m caminando desde la parada más cercana).`,
      failure: 'far',
    }
  }

  if (alightingStop.seq <= boardingStop.seq) {
    const fromBoarding = Math.round(
      haversineMeters(boardingStop.lat, boardingStop.lng, destination.lat, destination.lng)
    )
    if (fromBoarding <= MAX_WALK_METERS) {
      return {
        valid: false,
        boardingStop,
        alightingStop: boardingStop,
        destination,
        walkMeters: fromBoarding,
        stopsCount: 0,
        reason: `${destination.name} queda a ~${fromBoarding} m caminando de ${boardingStop.name}. No hace falta tomar el micro.`,
        failure: 'walk',
      }
    }
    return {
      valid: false,
      boardingStop,
      alightingStop,
      destination,
      walkMeters,
      stopsCount: 0,
      reason:
        alightingStop.seq === boardingStop.seq
          ? 'Sin combinación válida en este sentido: ya estás en la parada más cercana al destino.'
          : 'Sin combinación válida en este sentido: la parada de bajada tiene que venir después de tu parada de subida.',
      failure: 'direction',
    }
  }

  const stopsCount = alightingStop.seq - boardingStop.seq
  return {
    valid: true,
    boardingStop,
    alightingStop,
    destination,
    walkMeters,
    stopsCount,
    reason: `Subí en ${boardingStop.name} → Bajá en ${alightingStop.name} (${stopsCount} ${
      stopsCount === 1 ? 'parada' : 'paradas'
    }, caminata ~${walkMeters} m).`,
  }
}

/** Normaliza texto para búsqueda local insensible a tildes y mayúsculas. */
export function normalizeSearchText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

/** Filtra destinos y paradas localmente por nombre sin usar geocodificación externa. */
export function filterPlaces(
  destinations: DestinationRow[],
  stops: StopRow[],
  query: string
): PlaceSearchResult[] {
  const normalized = normalizeSearchText(query)
  const combined: PlaceSearchResult[] = [
    ...destinations.map((d) => ({
      kind: 'destination' as const,
      id: d.id,
      name: d.name,
      lat: d.lat,
      lng: d.lng,
    })),
    ...stops.map((s) => ({
      kind: 'stop' as const,
      id: s.id,
      name: s.name,
      lat: s.lat,
      lng: s.lng,
    })),
  ]

  if (!normalized) return combined
  return combined.filter((item) =>
    normalizeSearchText(item.name).includes(normalized)
  )
}

export function formatRouteLabel(name: string): string {
  return /^ruta\b/i.test(name.trim()) ? name.trim() : `Ruta ${name.trim()}`
}

export function formatEtaShort(eta: EtaEstimate): string {
  if (eta.status === 'inactive' || eta.status === 'stale') return 'Sin estimación'
  if (eta.status === 'arriving') return 'Llegando ahora'
  if (eta.status === 'passed') return 'Ya pasó'
  return `En ${eta.etaMinutes} min`
}

export function formatNextBusLabel(eta: EtaEstimate): string {
  if (eta.status === 'inactive' || eta.status === 'stale') return 'Sin estimación'
  if (eta.status === 'arriving') return 'Próximo micro llegando ahora'
  if (eta.status === 'passed') return 'El micro ya pasó'
  return `Próximo micro en ${eta.etaMinutes} min`
}

/**
 * Elige la única parada que el pasajero necesita ver en el mapa.
 * - Descarta las paradas por las que el micro ya pasó (según su avance sobre el trazado).
 * - Con ubicación del pasajero: la más cercana a él entre las que el micro aún no pasó.
 * - Sin ubicación: la próxima parada del micro.
 * - Sin micro: la más cercana al pasajero o la primera de la ruta.
 */
export function pickRelevantStop(
  path: [number, number][],
  stops: StopRow[],
  busPosition: { lat: number; lng: number } | null,
  userPosition: { lat: number; lng: number } | null
): StopRow | null {
  if (stops.length === 0) return null

  const ordered = [...stops].sort((a, b) => a.seq - b.seq)
  let candidates = ordered

  if (busPosition) {
    const busProgress = projectPointOntoPath(path, busPosition.lat, busPosition.lng).progressMeters
    const ahead = ordered.filter(
      (s) =>
        projectPointOntoPath(path, s.lat, s.lng).progressMeters >=
        busProgress - PASSED_TOLERANCE_METERS
    )
    if (ahead.length > 0) candidates = ahead
  }

  if (userPosition) {
    return findNearestStop(candidates, userPosition.lat, userPosition.lng)?.stop ?? null
  }

  return candidates[0]
}

/** Tramo del trazado entre dos puntos (proyectados sobre la ruta), en orden de recorrido. */
export function slicePathBetween(
  path: [number, number][],
  from: { lat: number; lng: number },
  to: { lat: number; lng: number }
): [number, number][] {
  if (path.length < 2) return path
  const cumulative = getCumulativePathDistances(path)
  const total = cumulative[cumulative.length - 1]
  if (total === 0) return path

  const a = projectPointOntoPath(path, from.lat, from.lng).progressMeters
  const b = projectPointOntoPath(path, to.lat, to.lng).progressMeters
  const [start, end] = a <= b ? [a, b] : [b, a]

  const startPt = interpolatePointAtFraction(path, start / total)
  const endPt = interpolatePointAtFraction(path, end / total)
  const inner = path.filter((_, i) => cumulative[i] > start && cumulative[i] < end)
  return [[startPt.lat, startPt.lng], ...inner, [endPt.lat, endPt.lng]]
}

// shortcut: caminata fija de 80 m/min
export const WALK_METERS_PER_MINUTE = 80

export function walkMinutes(meters: number): number {
  return Math.max(1, Math.round(meters / WALK_METERS_PER_MINUTE))
}

function isCoordinate(value: unknown, limit: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= limit
}

/**
 * Valida la posición del micro que llega de la base o de Realtime antes de usarla.
 * Una fila rota (coordenadas fuera de rango, texto, fecha inválida) no debe romper
 * el mapa ni el cálculo de llegada: se descarta la posición y el micro queda sin señal.
 */
export function sanitizeVehicleStatus(raw: unknown): VehicleStatusRow | null {
  if (!raw || typeof raw !== 'object') return null
  const row = raw as Record<string, unknown>
  if (typeof row.vehicle_id !== 'number' || !Number.isInteger(row.vehicle_id)) return null

  const hasPosition = isCoordinate(row.lat, 90) && isCoordinate(row.lng, 180)
  const updatedAt = typeof row.updated_at === 'string' ? row.updated_at : ''
  const validDate = updatedAt !== '' && Number.isFinite(Date.parse(updatedAt))

  return {
    vehicle_id: row.vehicle_id,
    lat: hasPosition ? (row.lat as number) : null,
    lng: hasPosition ? (row.lng as number) : null,
    source: row.source === 'sim' ? 'sim' : 'gps',
    is_active: row.is_active === true && hasPosition && validDate,
    updated_at: validDate ? updatedAt : new Date(0).toISOString(),
  }
}
