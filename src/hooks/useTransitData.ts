import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { LIVE_EVENT, liveTopic, parseLivePosition } from '../lib/liveLocation'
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
  // Hora (ms) de la última posición en vivo aplicada: la carga inicial no la pisa con una más vieja.
  const liveAtRef = useRef(0)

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
      const startedAt = Date.now()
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
        const savedStatus = sanitizeVehicleStatus(statusRes.data)
        setVehicleStatus((prev) => (liveAtRef.current >= startedAt ? prev : savedStatus))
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

    let channel: RealtimeChannel | null = null

    // Aviso en vivo por Broadcast: canal privado del bus, solo lectura para el pasajero.
    async function subscribeLive() {
      try {
        await supabase.realtime.setAuth()
      } catch {
        // Sin token nuevo igual se intenta: si no autoriza, el canal avisa con CHANNEL_ERROR.
      }
      if (!active) return
      channel = supabase
        .channel(liveTopic(DEFAULT_VEHICLE_ID), { config: { private: true } })
        .on('broadcast', { event: LIVE_EVENT }, (message) => {
          if (!active) return
          const receivedAt = Date.now()
          const next = parseLivePosition(message.payload, DEFAULT_VEHICLE_ID, receivedAt)
          if (!next) return
          liveAtRef.current = receivedAt
          setVehicleStatus(next)
          setNowMs(receivedAt)
        })
        .subscribe((status) => {
          if (!active) return
          window.clearTimeout(timeout)
          if (status === 'SUBSCRIBED') {
            setRealtimeState('subscribed')
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            setRealtimeState('error')
          }
        })
    }

    void subscribeLive()

    return () => {
      active = false
      window.clearTimeout(timeout)
      if (channel) void supabase.removeChannel(channel)
    }
  }, [reloadNonce])

  const namedStops = useMemo(() => stops.map(stop => ({
    ...stop, name: readablePlaceName(stop.name, `Parada ${stop.seq}`),
  })), [stops])
  const namedDestinations = useMemo(() => destinations.map(destination => ({
    ...destination, name: readablePlaceName(destination.name, `Destino ${destination.id}`),
  })), [destinations])

  // El pasajero sigue un solo bus: su ruta es la de ese bus, y solo ve las paradas de esa ruta.
  // Así una ruta nueva (p. ej. la 102 del motorista de prueba) no mezcla sus paradas.
  const vehicle = useMemo(
    () => vehicles.find((v) => v.id === DEFAULT_VEHICLE_ID) ?? vehicles[0] ?? null,
    [vehicles]
  )
  const route = useMemo(
    () => (vehicle ? routes.find((r) => r.id === vehicle.route_id) : undefined) ?? routes[0] ?? null,
    [routes, vehicle]
  )
  const routeStops = useMemo(
    () => (route ? namedStops.filter((stop) => stop.route_id === route.id) : namedStops),
    [namedStops, route]
  )

  return {
    loading,
    error,
    realtimeState,
    routes,
    route,
    stops: routeStops,
    destinations: namedDestinations,
    vehicles,
    vehicle,
    vehicleStatus,
    nowMs,
    reload,
    applyLocalStatus,
  }
}
