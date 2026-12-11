import { useCallback, useEffect, useState } from 'react'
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
  route: RouteRow | null
  stops: StopRow[]
  destinations: DestinationRow[]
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
  const [route, setRoute] = useState<RouteRow | null>(null)
  const [stops, setStops] = useState<StopRow[]>([])
  const [destinations, setDestinations] = useState<DestinationRow[]>([])
  const [vehicle, setVehicle] = useState<VehicleRow | null>(null)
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

    async function loadInitial() {
      setLoading(true)
      setError(null)

      const [routesRes, stopsRes, destinationsRes, vehiclesRes, statusRes] =
        await Promise.all([
          supabase.from('routes').select('id, name, direction, path').order('id'),
          supabase
            .from('stops')
            .select('id, route_id, seq, name, lat, lng')
            .order('seq', { ascending: true }),
          supabase.from('destinations').select('id, name, lat, lng').order('id'),
          supabase.from('vehicles').select('id, route_id, public_label').order('id'),
          supabase
            .from('vehicle_status')
            .select('vehicle_id, lat, lng, source, is_active, updated_at')
            .eq('vehicle_id', DEFAULT_VEHICLE_ID)
            .single(),
        ])

      if (cancelled) return

      const firstError =
        routesRes.error ??
        stopsRes.error ??
        destinationsRes.error ??
        vehiclesRes.error ??
        statusRes.error

      if (firstError) {
        setError(firstError.message)
        setLoading(false)
        return
      }

      setRoute((routesRes.data?.[0] as RouteRow | undefined) ?? null)
      setStops((stopsRes.data as StopRow[] | null) ?? [])
      setDestinations((destinationsRes.data as DestinationRow[] | null) ?? [])
      setVehicle((vehiclesRes.data?.[0] as VehicleRow | undefined) ?? null)
      setVehicleStatus((statusRes.data as VehicleStatusRow | null) ?? null)
      setNowMs(Date.now())
      setLoading(false)
    }

    void loadInitial()

    return () => {
      cancelled = true
    }
  }, [reloadNonce])

  useEffect(() => {
    setRealtimeState('connecting')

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
          const next = payload.new as VehicleStatusRow
          setVehicleStatus(next)
          setNowMs(Date.now())
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          setRealtimeState('subscribed')
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setRealtimeState('error')
        }
      })

    return () => {
      void supabase.removeChannel(channel)
    }
  }, [])

  return {
    loading,
    error,
    realtimeState,
    route,
    stops,
    destinations,
    vehicle,
    vehicleStatus,
    nowMs,
    reload,
    applyLocalStatus,
  }
}
