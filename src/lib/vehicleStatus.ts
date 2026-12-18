import type { VehicleStatusRow } from '../types/transit'

// Mismos topes que el CHECK de supabase/seguridad.sql: El Salvador con margen.
const LAT_MIN = 13.0
const LAT_MAX = 14.6
const LNG_MIN = -90.3
const LNG_MAX = -87.5

function isCoordinate(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
}

/**
 * Revisa una fila de vehicle_status antes de mostrarla en el mapa.
 * La base ya lo impide (CHECK vehicle_status_coords_sv), pero si llega algo raro
 * (coordenadas fuera de El Salvador, NaN, tipos cambiados) se descarta en vez de
 * romper el mapa del pasajero.
 */
export function sanitizeVehicleStatus(row: unknown): VehicleStatusRow | null {
  if (typeof row !== 'object' || row === null || Array.isArray(row)) return null
  const r = row as Record<string, unknown>

  if (typeof r.vehicle_id !== 'number' || !Number.isInteger(r.vehicle_id) || r.vehicle_id <= 0) return null
  if (typeof r.is_active !== 'boolean') return null
  if (r.source !== 'gps' && r.source !== 'sim') return null
  if (typeof r.updated_at !== 'string' || Number.isNaN(Date.parse(r.updated_at))) return null

  const noPosition = r.lat === null && r.lng === null
  if (!noPosition && !(isCoordinate(r.lat, LAT_MIN, LAT_MAX) && isCoordinate(r.lng, LNG_MIN, LNG_MAX))) {
    return null
  }
  // Un bus activo siempre trae posición.
  if (r.is_active && noPosition) return null

  return {
    vehicle_id: r.vehicle_id,
    lat: noPosition ? null : (r.lat as number),
    lng: noPosition ? null : (r.lng as number),
    source: r.source,
    is_active: r.is_active,
    updated_at: r.updated_at,
  }
}
