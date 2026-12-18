import { findNearestStop, getSignalStatus, haversineMeters, projectPointOntoPath } from './transit'
import type { RouteRow, StopRow, VehicleStatusRow } from '../types/transit'

/** El servidor anota cada llegada y salida de un bus en sus terminales (ver supabase/panel-flota.sql). */
export type TerminalEventKind = 'llegada' | 'salida'

export interface FleetTerminalEvent {
  id: number
  vehicle_id: number
  stop_id: number
  kind: TerminalEventKind
  driver_name: string | null
  happened_at: string
}

export interface FleetCompany {
  id: number
  name: string
}

export interface FleetBus {
  id: number
  routeId: number
  label: string
  driverName: string | null
  status: VehicleStatusRow | null
}

/** Un viaje de terminal a terminal. */
export interface FleetLeg {
  fromStopId: number
  toStopId: number
  departedMs: number
  arrivedMs: number
  driverName: string | null
}

/** Una vuelta: ida y regreso a la terminal de donde salió. */
export interface FleetLoop {
  startStopId: number
  departedMs: number
  returnedMs: number
  minutes: number
  driverName: string | null
}

export type FleetBusState = 'en_ruta' | 'en_terminal' | 'fuera_de_ruta' | 'sin_senal' | 'apagado'

export interface FleetBusSituation {
  state: FleetBusState
  ageSeconds: number
  /** Parada más cercana, si el bus está transmitiendo. */
  nearStop: StopRow | null
  distanceToRouteMeters: number | null
}

/** Meta de vueltas por bus al día, como en la maqueta. */
export const LOOPS_GOAL_PER_DAY = 8
/** Más lejos que esto del trazado cuenta como fuera del recorrido. */
export const OFF_ROUTE_METERS = 300
/** Igual que el radio de llegada a terminal del servidor. */
export const TERMINAL_RADIUS_METERS = 100
/** Un viaje de más de 4 horas no es un viaje: el motorista olvidó apagar o perdió señal. */
const MAX_LEG_MS = 4 * 60 * 60 * 1000

/** El Salvador no tiene horario de verano: siempre UTC-6. */
const SV_OFFSET_MS = -6 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

/** Inicio del día de hoy en El Salvador, en milisegundos UTC. */
export function startOfDaySalvadorMs(nowMs: number): number {
  const localMs = nowMs + SV_OFFSET_MS
  return Math.floor(localMs / DAY_MS) * DAY_MS - SV_OFFSET_MS
}

const clockFormat = new Intl.DateTimeFormat('es-SV', {
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'America/El_Salvador',
})

/** Hora de El Salvador, p. ej. «5:10 a. m.». */
export function formatClock(ms: number): string {
  return clockFormat.format(new Date(ms))
}

/** «U-01» a partir del id, para nombrar unidades cortas en el mapa. */
export function unitTag(id: number): string {
  return `U-${String(id).padStart(2, '0')}`
}

function toMs(iso: string): number {
  const ms = Date.parse(iso)
  return Number.isFinite(ms) ? ms : NaN
}

/** Arma los viajes de un bus: una salida de A seguida de la llegada a otra terminal B. */
export function buildLegs(events: FleetTerminalEvent[]): FleetLeg[] {
  const sorted = [...events]
    .filter((e) => Number.isFinite(toMs(e.happened_at)))
    .sort((a, b) => toMs(a.happened_at) - toMs(b.happened_at) || a.id - b.id)

  const legs: FleetLeg[] = []
  let departure: FleetTerminalEvent | null = null
  for (const event of sorted) {
    if (event.kind === 'salida') {
      departure = event
      continue
    }
    if (departure && event.stop_id !== departure.stop_id) {
      const departedMs = toMs(departure.happened_at)
      const arrivedMs = toMs(event.happened_at)
      if (arrivedMs - departedMs <= MAX_LEG_MS) {
        legs.push({
          fromStopId: departure.stop_id,
          toStopId: event.stop_id,
          departedMs,
          arrivedMs,
          driverName: departure.driver_name ?? event.driver_name,
        })
      }
    }
    // Una llegada cierra cualquier salida pendiente, aunque vuelva a la misma terminal.
    departure = null
  }
  return legs
}

/** Junta viajes de ida y regreso (A→B y luego B→A) en vueltas. */
export function buildLoops(legs: FleetLeg[]): FleetLoop[] {
  const loops: FleetLoop[] = []
  let i = 0
  while (i < legs.length - 1) {
    const out = legs[i]
    const back = legs[i + 1]
    const pairs =
      back.fromStopId === out.toStopId &&
      back.toStopId === out.fromStopId &&
      back.departedMs >= out.arrivedMs &&
      back.departedMs - out.arrivedMs <= MAX_LEG_MS
    if (pairs) {
      loops.push({
        startStopId: out.fromStopId,
        departedMs: out.departedMs,
        returnedMs: back.arrivedMs,
        minutes: Math.round((back.arrivedMs - out.departedMs) / 60000),
        driverName: out.driverName ?? back.driverName,
      })
      i += 2
    } else {
      i += 1
    }
  }
  return loops
}

/** Vueltas de cada bus a partir de los eventos del día. */
export function loopsByBus(events: FleetTerminalEvent[]): Map<number, FleetLoop[]> {
  const byBus = new Map<number, FleetTerminalEvent[]>()
  for (const event of events) {
    const list = byBus.get(event.vehicle_id) ?? []
    list.push(event)
    byBus.set(event.vehicle_id, list)
  }
  const result = new Map<number, FleetLoop[]>()
  for (const [busId, list] of byBus) result.set(busId, buildLoops(buildLegs(list)))
  return result
}

export function averageLoopMinutes(loops: FleetLoop[]): number | null {
  if (loops.length === 0) return null
  return Math.round(loops.reduce((sum, loop) => sum + loop.minutes, 0) / loops.length)
}

/** Primera y última parada de la ruta: las terminales donde se cuentan las vueltas. */
export function routeTerminals(stops: StopRow[], routeId: number): StopRow[] {
  const own = stops.filter((s) => s.route_id === routeId).sort((a, b) => a.seq - b.seq)
  if (own.length === 0) return []
  if (own.length === 1) return [own[0]]
  return [own[0], own[own.length - 1]]
}

/** Qué está haciendo el bus ahora, según su última señal. */
export function classifyBus(
  status: VehicleStatusRow | null,
  route: RouteRow | null,
  stops: StopRow[],
  nowMs: number
): FleetBusSituation {
  const signal = getSignalStatus(status, nowMs)
  if (signal.state === 'inactive' || !status || status.lat == null || status.lng == null) {
    return { state: 'apagado', ageSeconds: signal.ageSeconds, nearStop: null, distanceToRouteMeters: null }
  }

  const routeStops = route ? stops.filter((s) => s.route_id === route.id) : []
  const nearStop = findNearestStop(routeStops, status.lat, status.lng)?.stop ?? null
  const distance = route ? projectPointOntoPath(route.path, status.lat, status.lng).distanceToPathMeters : null
  const situation = {
    ageSeconds: signal.ageSeconds,
    nearStop,
    distanceToRouteMeters: distance != null && Number.isFinite(distance) ? Math.round(distance) : null,
  }

  if (signal.state === 'stale') return { state: 'sin_senal', ...situation }
  if (situation.distanceToRouteMeters != null && situation.distanceToRouteMeters > OFF_ROUTE_METERS) {
    return { state: 'fuera_de_ruta', ...situation }
  }
  const { lat, lng } = status
  const atTerminal = route
    ? routeTerminals(stops, route.id).find(
        (t) => haversineMeters(lat, lng, t.lat, t.lng) <= TERMINAL_RADIUS_METERS
      )
    : undefined
  if (atTerminal) return { state: 'en_terminal', ...situation, nearStop: atTerminal }
  return { state: 'en_ruta', ...situation }
}

export const STATE_LABEL: Record<FleetBusState, string> = {
  en_ruta: 'En ruta',
  en_terminal: 'En terminal',
  fuera_de_ruta: 'Fuera del recorrido',
  sin_senal: 'Sin señal',
  apagado: 'Sin transmitir',
}

/** Primera línea del panel en vivo, p. ej. «5 de 8 buses van en ruta». */
export function liveHeadline(states: FleetBusState[]): string {
  const total = states.length
  if (total === 0) return 'Tu empresa todavía no tiene buses asignados'
  const working = states.filter((s) => s === 'en_ruta' || s === 'en_terminal').length
  const noun = total === 1 ? 'bus' : 'buses'
  if (working === total) return total === 1 ? 'Tu bus va en ruta' : `Los ${total} buses van en ruta`
  return `${working} de ${total} ${noun} ${working === 1 ? 'va' : 'van'} en ruta`
}

/** Hacia dónde va el bus, según su último evento de terminal. */
export function headingStop(
  lastEvent: FleetTerminalEvent | undefined,
  terminals: StopRow[]
): StopRow | null {
  if (!lastEvent || lastEvent.kind !== 'salida' || terminals.length < 2) return null
  return terminals.find((t) => t.id !== lastEvent.stop_id) ?? null
}
