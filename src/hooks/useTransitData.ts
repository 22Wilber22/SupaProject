import { useCallback, useEffect, useMemo, useState } from 'react'
import { readablePlaceName } from '../lib/placeNames'
import { sanitizeVehicleStatus } from '../lib/transit'
import { supabase } from '../lib/supabase'
import type {
  DestinationRow,
  RouteRow,
  StopRow,
  VehicleRow,
  VehicleStatusRow,
} from '../types/transit'

export type RealtimeConnectionState = 'connecting' | 'subscribed' | 'error'

export interface TransitDataState {
  loading: boolean
  error: string | null
  realtimeState: RealtimeConnectionState
  routes: RouteRow[]
  route: RouteRow | null
  stops: StopRow[]
  destinations: DestinationRow[]
  vehicles: VehicleRow[]
  vehicle: VehicleRow | null
  vehicleStatus: VehicleStatusRow | null
  nowMs: number
  reload: () => void
  applyLocalStatus: (next: VehicleStatusRow) => void
}

const DEFAULT_VEHICLE_ID = 1

export function useTransitData(): TransitDataState {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [realtimeState, setRealtimeState] =
    useState<RealtimeConnectionState>('connecting')
  const [routes, setRoutes] = useState<RouteRow[]>([])
  const [stops, setStops] = useState<StopRow[]>([])
  const [destinations, setDestinations] = useState<DestinationRow[]>([])
  const [vehicles, setVehicles] = useState<VehicleRow[]>([])
  const [vehicleStatus, setVehicleStatus] = useState<VehicleStatusRow | null>(null)
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [reloadNonce, setReloadNonce] = useState(0)

  const reload = useCallback(() => {
    setReloadNonce((n) => n + 1)
  }, [])

  const applyLocalStatus = useCallback((next: VehicleStatusRow) => {
    setVehicleStatus(next)
    setNowMs(Date.now())
  }, [])

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now())
    }, 1000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    let cancelled = false
    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 15000)

    async function loadInitial() {
      setLoading(true)
      setError(null)

      try {
        const [routesRes, stopsRes, destinationsRes, vehiclesRes, statusRes] =
          await Promise.all([
            supabase.from('routes').select('id, name, direction, path').order('id').abortSignal(controller.signal),
            supabase
              .from('stops')
              .select('id, route_id, seq, name, lat, lng')
              .order('seq', { ascending: true }).abortSignal(controller.signal),
            supabase.from('destinations').select('id, name, lat, lng').order('id').abortSignal(controller.signal),
            supabase.from('vehicles').select('id, route_id, public_label').order('id').abortSignal(controller.signal),
            supabase
              .from('vehicle_status')
              .select('vehicle_id, lat, lng, source, is_active, updated_at')
              .eq('vehicle_id', DEFAULT_VEHICLE_ID)
              .abortSignal(controller.signal).single(),
          ])

        if (cancelled) return

        const firstError =
          routesRes.error ??
          stopsRes.error ??
          destinationsRes.error ??
          vehiclesRes.error ??
          statusRes.error

        if (firstError) {
          setError('No pudimos cargar las rutas y paradas. Revisá tu conexión y probá de nuevo.')
          setLoading(false)
          return
        }

        setRoutes((routesRes.data as RouteRow[] | null) ?? [])
        setStops((stopsRes.data as StopRow[] | null) ?? [])
        setDestinations((destinationsRes.data as DestinationRow[] | null) ?? [])
        setVehicles((vehiclesRes.data as VehicleRow[] | null) ?? [])
        setVehicleStatus(sanitizeVehicleStatus(statusRes.data))
        setNowMs(Date.now())
        setLoading(false)
      } catch {
        if (cancelled) return
        setError('No pudimos cargar las rutas y paradas. Revisá tu conexión y probá de nuevo.')
        setLoading(false)
      } finally {
        window.clearTimeout(timeout)
      }
    }

    void loadInitial()

    return () => {
      cancelled = true
      window.clearTimeout(timeout)
      controller.abort()
    }
  }, [reloadNonce])

  useEffect(() => {
    let active = true
    setRealtimeState('connecting')
    const timeout = window.setTimeout(() => {
      if (active) setRealtimeState('error')
    }, 15000)

    const channel = supabase
      .channel(`vehicle-status-${DEFAULT_VEHICLE_ID}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'vehicle_status',
          filter: `vehicle_id=eq.${DEFAULT_VEHICLE_ID}`,
        },
        (payload) => {
          if (!active) return
          const next = sanitizeVehicleStatus(payload.new)
          if (!next || next.vehicle_id !== DEFAULT_VEHICLE_ID) return
          setVehicleStatus(next)
          setNowMs(Date.now())
        }
      )
      .subscribe((status) => {
        if (!active) return
        window.clearTimeout(timeout)
        if (status === 'SUBSCRIBED') {
          setRealtimeState('subscribed')
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          setRealtimeState('error')
        }
      })

    return () => {
      active = false
      window.clearTimeout(timeout)
      void supabase.removeChannel(channel)
    }
  }, [reloadNonce])

  const namedStops = useMemo(() => stops.map(stop => ({
    ...stop, name: readablePlaceName(stop.name, `Parada ${stop.seq}`),
  })), [stops])
  const namedDestinations = useMemo(() => destinations.map(destination => ({
    ...destination, name: readablePlaceName(destination.name, `Destino ${destination.id}`),
  })), [destinations])

  return {
    loading,
    error,
    realtimeState,
    routes,
    route: routes[0] ?? null,
    stops: namedStops,
    destinations: namedDestinations,
    vehicles,
    vehicle: vehicles[0] ?? null,
    vehicleStatus,
    nowMs,
    reload,
    applyLocalStatus,
  }
}
