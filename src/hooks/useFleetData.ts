import { useCallback, useEffect, useMemo, useState } from 'react'
import { startOfDaySalvadorMs, type FleetBus, type FleetTerminalEvent } from '../lib/fleet'
import {
  fetchCompanyBuses,
  fetchEventsSince,
  fetchRoutesAndStops,
  statusFilterFor,
} from '../lib/fleetApi'
import { supabase } from '../lib/supabase'
import type { RouteRow, StopRow, VehicleStatusRow } from '../types/transit'
import type { RealtimeConnectionState } from './useTransitData'

export interface FleetDataState {
  loading: boolean
  error: string | null
  realtimeState: RealtimeConnectionState
  buses: FleetBus[]
  routes: RouteRow[]
  stops: StopRow[]
  events: FleetTerminalEvent[]
  nowMs: number
  reload: () => void
}

/** Cada cuánto se vuelven a pedir las llegadas y salidas del día. */
export const EVENTS_REFRESH_MS = 60_000

const LOAD_ERROR = 'No pudimos cargar tus buses. Revisá tu conexión y probá de nuevo.'

export function useFleetData(companyId: number): FleetDataState {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [realtimeState, setRealtimeState] = useState<RealtimeConnectionState>('connecting')
  const [buses, setBuses] = useState<FleetBus[]>([])
  const [routes, setRoutes] = useState<RouteRow[]>([])
  const [stops, setStops] = useState<StopRow[]>([])
  const [events, setEvents] = useState<FleetTerminalEvent[]>([])
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [reloadNonce, setReloadNonce] = useState(0)

  const reload = useCallback(() => setReloadNonce((n) => n + 1), [])

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  // Buses, rutas y paradas de la empresa.
  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    ;(async () => {
      try {
        const nextBuses = await fetchCompanyBuses(companyId)
        const routeIds = [...new Set(nextBuses.map((b) => b.routeId))]
        const { routes: nextRoutes, stops: nextStops } = await fetchRoutesAndStops(routeIds)
        if (cancelled) return
        setBuses(nextBuses)
        setRoutes(nextRoutes)
        setStops(nextStops)
        setLoading(false)
      } catch {
        if (cancelled) return
        setError(LOAD_ERROR)
        setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [companyId, reloadNonce])

  const busIdsKey = buses.map((b) => b.id).join(',')
  const busIds = useMemo(
    () => (busIdsKey ? busIdsKey.split(',').map(Number) : []),
    [busIdsKey]
  )

  // Llegadas y salidas de hoy, cada minuto. El RLS ya filtra por empresa;
  // aquí se dejan solo los buses de la empresa elegida (por si la cuenta tiene varias).
  useEffect(() => {
    if (busIds.length === 0) {
      setEvents([])
      return
    }
    let cancelled = false
    const ids = new Set(busIds)
    const load = () => {
      const since = new Date(startOfDaySalvadorMs(Date.now())).toISOString()
      fetchEventsSince(since)
        .then((rows) => {
          if (!cancelled) setEvents(rows.filter((e) => ids.has(e.vehicle_id)))
        })
        .catch(() => {
          // Se conservan las vueltas ya cargadas; el siguiente intento puede salir bien.
        })
    }
    load()
    const timer = window.setInterval(load, EVENTS_REFRESH_MS)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [busIds, reloadNonce])

  // Posiciones en vivo.
  useEffect(() => {
    if (busIds.length === 0) return
    let active = true
    const ids = new Set(busIds)
    setRealtimeState('connecting')
    const timeout = window.setTimeout(() => {
      if (active) setRealtimeState('error')
    }, 15000)

    const channel = supabase
      .channel(`fleet-status-${companyId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'vehicle_status', filter: statusFilterFor(busIds) },
        (payload) => {
          if (!active) return
          const next = payload.new as VehicleStatusRow
          if (!ids.has(next.vehicle_id)) return
          setBuses((prev) => prev.map((b) => (b.id === next.vehicle_id ? { ...b, status: next } : b)))
        }
      )
      .subscribe((status) => {
        if (!active) return
        if (status === 'SUBSCRIBED') {
          window.clearTimeout(timeout)
          setRealtimeState('subscribed')
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          window.clearTimeout(timeout)
          setRealtimeState('error')
        }
      })

    return () => {
      active = false
      window.clearTimeout(timeout)
      void supabase.removeChannel(channel)
    }
  }, [busIds, companyId])

  return { loading, error, realtimeState, buses, routes, stops, events, nowMs, reload }
}
