import { supabase } from './supabase'
import type { FleetBus, FleetCompany, FleetTerminalEvent } from './fleet'
import type { RouteRow, StopRow, VehicleStatusRow } from '../types/transit'

/**
 * Lecturas del panel de flota. Todas pasan por el RLS de Supabase
 * (supabase/panel-flota.sql): un dueño solo recibe filas de sus empresas,
 * aunque alguien cambie un id en el navegador.
 * Los filtros van como parámetros de supabase-js, nunca armando SQL a mano.
 */

const STATUS_COLUMNS = 'vehicle_id, lat, lng, source, is_active, updated_at'

export async function fetchMyCompanies(): Promise<FleetCompany[]> {
  const { data, error } = await supabase.from('fleet_companies').select('id, name').order('name')
  if (error) throw error
  return (data ?? []) as FleetCompany[]
}

/** PostgREST devuelve una relación uno a uno como objeto o como lista según la versión. */
function one<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null
  return value ?? null
}

interface FleetVehicleRowRaw {
  vehicle_id: number
  vehicles:
    | {
        id: number
        route_id: number
        public_label: string
        vehicle_status: VehicleStatusRow | VehicleStatusRow[] | null
        drivers: { display_name: string } | { display_name: string }[] | null
      }
    | null
}

export function toFleetBuses(rows: FleetVehicleRowRaw[]): FleetBus[] {
  const buses: FleetBus[] = []
  for (const row of rows) {
    const vehicle = row.vehicles
    if (!vehicle) continue
    buses.push({
      id: vehicle.id,
      routeId: vehicle.route_id,
      label: vehicle.public_label,
      driverName: one(vehicle.drivers)?.display_name ?? null,
      status: one(vehicle.vehicle_status),
    })
  }
  return buses.sort((a, b) => a.id - b.id)
}

export async function fetchCompanyBuses(companyId: number): Promise<FleetBus[]> {
  const { data, error } = await supabase
    .from('fleet_vehicles')
    .select(
      `vehicle_id, vehicles(id, route_id, public_label, vehicle_status(${STATUS_COLUMNS}), drivers(display_name))`
    )
    .eq('company_id', companyId)
  if (error) throw error
  return toFleetBuses((data ?? []) as unknown as FleetVehicleRowRaw[])
}

export async function fetchRoutesAndStops(
  routeIds: number[]
): Promise<{ routes: RouteRow[]; stops: StopRow[] }> {
  if (routeIds.length === 0) return { routes: [], stops: [] }
  const [routesRes, stopsRes] = await Promise.all([
    supabase.from('routes').select('id, name, direction, path').in('id', routeIds),
    supabase
      .from('stops')
      .select('id, route_id, seq, name, lat, lng')
      .in('route_id', routeIds)
      .order('seq', { ascending: true }),
  ])
  if (routesRes.error) throw routesRes.error
  if (stopsRes.error) throw stopsRes.error
  return {
    routes: (routesRes.data ?? []) as RouteRow[],
    stops: (stopsRes.data ?? []) as StopRow[],
  }
}

/**
 * Tope pedido por consulta. Supabase además corta en su «max rows» (1000 por defecto),
 * que alcanza para unos 25 buses con 40 eventos al día cada uno.
 */
const MAX_EVENTS = 1000

export async function fetchEventsSince(sinceIso: string): Promise<FleetTerminalEvent[]> {
  const { data, error } = await supabase
    .from('fleet_terminal_events')
    .select('id, vehicle_id, stop_id, kind, driver_name, happened_at')
    .gte('happened_at', sinceIso)
    .order('happened_at', { ascending: true })
    .limit(MAX_EVENTS)
  if (error) throw error
  return (data ?? []) as FleetTerminalEvent[]
}

/** Filtro de Realtime para los buses de la empresa. Solo ids enteros; con muchos, se filtra en el navegador. */
export function statusFilterFor(busIds: number[]): string | undefined {
  const safe = busIds.filter((id) => Number.isInteger(id) && id > 0)
  if (safe.length === 0 || safe.length > 100) return undefined
  return `vehicle_id=in.(${safe.join(',')})`
}
