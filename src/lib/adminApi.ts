import { supabase } from './supabase'
import { friendlyAdminError, toSavePayload, type RouteDraft } from './adminRoutes'
import type { RouteRow, StopRow } from '../types/transit'

/**
 * Llamadas a Supabase del panel admin. Todo va con el cliente oficial
 * (parámetros, nunca SQL armado con texto) y con la clave pública: el
 * permiso de escribir lo decide la RLS de supabase/admin-panel.sql.
 */

export type AdminCheck = 'admin' | 'not-admin' | 'missing-sql' | 'error'

export async function checkIsAdmin(): Promise<AdminCheck> {
  const { data, error } = await supabase.rpc('is_admin')
  if (error) {
    return error.code === 'PGRST202' || error.code === '42883' ? 'missing-sql' : 'error'
  }
  return data === true ? 'admin' : 'not-admin'
}

export async function loadRoutesAndStops(): Promise<
  { routes: RouteRow[]; stops: StopRow[] } | { error: string }
> {
  const [routesRes, stopsRes] = await Promise.all([
    supabase.from('routes').select('id, name, direction, path').order('id'),
    supabase.from('stops').select('id, route_id, seq, name, lat, lng').order('seq'),
  ])
  if (routesRes.error || stopsRes.error) {
    return { error: 'No pudimos cargar las rutas. Revisá tu conexión y probá de nuevo.' }
  }
  return {
    routes: (routesRes.data as RouteRow[] | null) ?? [],
    stops: (stopsRes.data as StopRow[] | null) ?? [],
  }
}

export async function saveRoute(
  draft: RouteDraft
): Promise<{ id: number } | { error: string }> {
  const { data, error } = await supabase.rpc('admin_guardar_ruta', toSavePayload(draft))
  if (error) return { error: friendlyAdminError(error) }
  return { id: Number(data) }
}

export async function deleteRoute(routeId: number): Promise<{ error: string } | null> {
  const { error } = await supabase.rpc('admin_borrar_ruta', { p_route_id: routeId })
  return error ? { error: friendlyAdminError(error) } : null
}
