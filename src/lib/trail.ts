/**
 * Trayecto del motorista: cada punto GPS que toma el celular mientras comparte ubicación
 * se guarda en public.vehicle_trail (supabase/trayecto-102.sql) para después sacar las
 * paradas (scripts/paradas).
 *
 * Los puntos se juntan en una cola en memoria y se mandan por lotes. Si no hay señal, el
 * lote vuelve a la cola y se reintenta en el siguiente envío: un corte de red no pierde puntos.
 */

/** Cada cuánto se manda lo que hay en la cola. */
export const TRAIL_FLUSH_MS = 15000
/** Si la cola llega a este tamaño se manda sin esperar. */
export const TRAIL_FLUSH_AT = 10
/** Máximo de puntos por envío. */
export const TRAIL_BATCH_MAX = 200
/** Tope de la cola (≈ 4 h a un punto cada 3 s). Si se llena, se descarta lo más viejo. */
export const TRAIL_QUEUE_MAX = 5000

// Mismos topes que la base (CHECK de vehicle_trail) y que liveLocation.
const LAT_MIN = 13.0
const LAT_MAX = 14.6
const LNG_MIN = -90.3
const LNG_MAX = -87.5
const ACCURACY_MAX_M = 10000
const SPEED_MAX_MPS = 70

export interface TrailPoint {
  vehicle_id: number
  lat: number
  lng: number
  accuracy_m: number | null
  speed_mps: number | null
  recorded_at: string
}

export interface TrailCoords {
  latitude: number
  longitude: number
  accuracy?: number | null
  speed?: number | null
}

function inRange(value: number, min: number, max: number): boolean {
  return Number.isFinite(value) && value >= min && value <= max
}

function optional(value: number | null | undefined, max: number): number | null {
  if (value === null || value === undefined || !inRange(value, 0, max)) return null
  return Math.round(value * 10) / 10
}

/** Arma un punto desde lo que da el GPS. Null si la posición está fuera de El Salvador. */
export function makeTrailPoint(
  vehicleId: number,
  coords: TrailCoords,
  timestampMs: number
): TrailPoint | null {
  if (!Number.isInteger(vehicleId) || vehicleId <= 0) return null
  if (!inRange(coords.latitude, LAT_MIN, LAT_MAX)) return null
  if (!inRange(coords.longitude, LNG_MIN, LNG_MAX)) return null
  if (!Number.isFinite(timestampMs)) return null
  return {
    vehicle_id: vehicleId,
    lat: Number(coords.latitude.toFixed(6)),
    lng: Number(coords.longitude.toFixed(6)),
    accuracy_m: optional(coords.accuracy, ACCURACY_MAX_M),
    speed_mps: optional(coords.speed, SPEED_MAX_MPS),
    recorded_at: new Date(timestampMs).toISOString(),
  }
}

export interface TrailStats {
  sent: number
  pending: number
  dropped: number
}

export interface TrailRecorder {
  add(point: TrailPoint): void
  /** Manda lo que haya en la cola (un lote a la vez). Devuelve true si quedó vacía. */
  flush(): Promise<boolean>
  stats(): TrailStats
}

export function createTrailRecorder(
  send: (points: TrailPoint[]) => Promise<boolean>,
  onChange?: (stats: TrailStats) => void
): TrailRecorder {
  let queue: TrailPoint[] = []
  let sent = 0
  let dropped = 0
  let inFlight: Promise<boolean> | null = null

  const stats = (): TrailStats => ({ sent, pending: queue.length, dropped })
  const notify = () => onChange?.(stats())

  async function sendAll(): Promise<boolean> {
    while (queue.length > 0) {
      const batch = queue.slice(0, TRAIL_BATCH_MAX)
      let ok = false
      try {
        ok = await send(batch)
      } catch {
        ok = false
      }
      if (!ok) return false
      // Mientras se mandaba pudieron entrar puntos nuevos o descartarse viejos si la
      // cola se llenó: quitar solo los del lote que siguen en la cola.
      const delivered = new Set(batch)
      queue = queue.filter((p) => !delivered.has(p))
      sent += batch.length
      notify()
    }
    return true
  }

  function flush(): Promise<boolean> {
    if (!inFlight) {
      inFlight = sendAll().finally(() => {
        inFlight = null
      })
    }
    return inFlight
  }

  return {
    add(point) {
      queue.push(point)
      if (queue.length > TRAIL_QUEUE_MAX) {
        dropped += queue.length - TRAIL_QUEUE_MAX
        queue = queue.slice(queue.length - TRAIL_QUEUE_MAX)
      }
      notify()
      if (queue.length >= TRAIL_FLUSH_AT) void flush()
    },
    flush,
    stats,
  }
}
