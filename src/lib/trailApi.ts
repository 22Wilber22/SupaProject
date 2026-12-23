import { supabase } from './supabase'
import type { TrailPoint } from './trail'

const SEND_TIMEOUT_MS = 10000

/**
 * Guarda un lote de puntos del trayecto. La RLS de vehicle_trail solo deja insertar al
 * motorista asignado y solo puntos de su vehículo. No pide las filas de vuelta: el
 * motorista no tiene permiso de lectura sobre la tabla.
 */
export async function sendTrailPoints(points: TrailPoint[]): Promise<boolean> {
  if (points.length === 0) return true
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), SEND_TIMEOUT_MS)
  try {
    const { error } = await supabase
      .from('vehicle_trail')
      .insert(points)
      .abortSignal(controller.signal)
    return !error
  } catch {
    return false
  } finally {
    clearTimeout(timeout)
  }
}
