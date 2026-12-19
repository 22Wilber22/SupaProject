import type { LocationSource, VehicleStatusRow } from '../types/transit'

/**
 * Aviso en vivo por Realtime Broadcast.
 *
 * El motorista manda su posición al canal privado `vehiculo:<id>` y los pasajeros escuchan
 * ese canal. Los permisos están en supabase/aviso-en-vivo.sql: cualquiera escucha, y solo
 * el motorista asignado al vehículo puede publicar.
 */
export const LIVE_EVENT = 'posicion'

/** Cada cuánto se guarda la posición en vehicle_status (carga inicial, vueltas, panel de flota). */
export const PERSIST_INTERVAL_MS = 6000

// Mismos topes que el panel admin: El Salvador con margen.
const LAT_MIN = 13.0
const LAT_MAX = 14.6
const LNG_MIN = -90.3
const LNG_MAX = -87.5
const MAX_VEHICLE_ID = 32767

export function liveTopic(vehicleId: number): string {
  return `vehiculo:${vehicleId}`
}

/** Lo que viaja por el canal. Sin updated_at: el pasajero usa su propia hora de llegada. */
export interface LivePosition {
  vehicle_id: number
  lat: number | null
  lng: number | null
  source: LocationSource
  is_active: boolean
}

function isValidVehicleId(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= MAX_VEHICLE_ID
}

function isCoordinate(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
}

/**
 * Valida un mensaje recibido por el canal antes de usarlo. Devuelve null si no es del
 * vehículo esperado o si algún campo está fuera de lo permitido.
 * updated_at es la hora en que llegó al celular del pasajero, así la edad de la señal
 * no depende del reloj del celular del motorista.
 */
export function parseLivePosition(
  payload: unknown,
  expectedVehicleId: number,
  receivedAtMs: number
): VehicleStatusRow | null {
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) return null
  const p = payload as Record<string, unknown>

  if (!isValidVehicleId(p.vehicle_id) || p.vehicle_id !== expectedVehicleId) return null
  if (typeof p.is_active !== 'boolean') return null
  if (p.source !== 'gps' && p.source !== 'sim') return null

  const hasPosition = p.lat !== null && p.lat !== undefined
  let lat: number | null = null
  let lng: number | null = null
  if (hasPosition || (p.lng !== null && p.lng !== undefined)) {
    if (!isCoordinate(p.lat, LAT_MIN, LAT_MAX) || !isCoordinate(p.lng, LNG_MIN, LNG_MAX)) return null
    lat = p.lat
    lng = p.lng
  }
  // Un bus activo siempre trae posición.
  if (p.is_active && lat === null) return null

  return {
    vehicle_id: p.vehicle_id,
    lat,
    lng,
    source: p.source,
    is_active: p.is_active,
    updated_at: new Date(receivedAtMs).toISOString(),
  }
}

export interface PersistState {
  atMs: number
  isActive: boolean
}

/**
 * Decide si esta posición también se guarda en la tabla: siempre al arrancar o detener,
 * y si no, como mucho cada PERSIST_INTERVAL_MS.
 */
export function shouldPersist(last: PersistState | null, isActive: boolean, nowMs: number): boolean {
  if (!last) return true
  if (last.isActive !== isActive) return true
  return nowMs - last.atMs >= PERSIST_INTERVAL_MS
}
