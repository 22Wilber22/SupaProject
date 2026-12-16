import type { RouteRow, StopRow } from '../types/transit'
import {
  DEFAULT_BUS_SPEED_MPS,
  haversineMeters,
  MAX_WALK_METERS,
  projectPointOntoPath,
  WALK_METERS_PER_MINUTE,
} from './transit'

// shortcut: caminata máxima entre la parada de bajada y la del siguiente bus
export const MAX_TRANSFER_WALK_METERS = 400
// shortcut: espera fija estimada cada vez que se toma un bus, sin horarios reales
export const BUS_WAIT_MINUTES = 5
const BUS_METERS_PER_MINUTE = DEFAULT_BUS_SPEED_MPS * 60
const MAX_OPTIONS = 3
/** Una alternativa que tarda más que esto sobre la mejor no se muestra. */
const MAX_EXTRA_MINUTES = 15
/** Por debajo de esto no hace falta decir que camine: ya está en la parada. */
export const MIN_WALK_TO_MENTION_METERS = 30

export interface LatLng {
  lat: number
  lng: number
}

export interface NamedPoint extends LatLng {
  name: string
}

/** Una ruta (un sentido) con sus paradas; `test` marca las rutas de prueba locales. */
export interface NetworkRoute {
  route: RouteRow
  stops: StopRow[]
  test?: boolean
}

export interface WalkLeg {
  kind: 'walk'
  from: NamedPoint
  to: NamedPoint
  meters: number
  minutes: number
}

export interface BusLeg {
  kind: 'bus'
  route: RouteRow
  board: StopRow
  alight: StopRow
  stopsCount: number
  meters: number
  minutes: number
  test: boolean
}

export type TripLeg = WalkLeg | BusLeg

export interface Itinerary {
  legs: TripLeg[]
  transfers: number
  totalMinutes: number
  walkMeters: number
}

export type PlanFailure = 'origin_far' | 'destination_far' | 'no_connection'

export interface PlanResult {
  options: Itinerary[]
  failure: PlanFailure | null
}

interface IndexedStop {
  stop: StopRow
  index: number
  progress: number
}

interface IndexedRoute {
  source: NetworkRoute
  stops: IndexedStop[]
}

interface NearStop {
  at: IndexedStop
  meters: number
}

const walkTime = (meters: number) => meters / WALK_METERS_PER_MINUTE

function indexRoute(source: NetworkRoute): IndexedRoute {
  const ordered = [...source.stops].sort((a, b) => a.seq - b.seq)
  return {
    source,
    stops: ordered.map((stop, index) => ({
      stop,
      index,
      progress: projectPointOntoPath(source.route.path, stop.lat, stop.lng).progressMeters,
    })),
  }
}

function stopsNear(route: IndexedRoute, point: LatLng, maxMeters: number): NearStop[] {
  const near: NearStop[] = []
  for (const at of route.stops) {
    const meters = haversineMeters(point.lat, point.lng, at.stop.lat, at.stop.lng)
    if (meters <= maxMeters) near.push({ at, meters })
  }
  return near
}

function walkLeg(from: NamedPoint, to: NamedPoint, meters: number): WalkLeg {
  const rounded = Math.round(meters)
  const minutes = rounded < MIN_WALK_TO_MENTION_METERS ? 0 : Math.max(1, Math.round(walkTime(rounded)))
  return { kind: 'walk', from, to, meters: rounded, minutes }
}

function busLeg(route: IndexedRoute, board: IndexedStop, alight: IndexedStop): BusLeg {
  const meters = Math.max(0, Math.round(alight.progress - board.progress))
  return {
    kind: 'bus',
    route: route.source.route,
    board: board.stop,
    alight: alight.stop,
    stopsCount: alight.index - board.index,
    meters,
    minutes: Math.max(1, Math.round(meters / BUS_METERS_PER_MINUTE)),
    test: Boolean(route.source.test),
  }
}

/** Un tramo en bus solo sirve si avanza en el sentido de la ruta. */
const rides = (board: IndexedStop, alight: IndexedStop) =>
  alight.index > board.index && alight.progress > board.progress

const asPoint = (stop: StopRow): NamedPoint => ({ name: stop.name, lat: stop.lat, lng: stop.lng })

interface Candidate {
  key: string
  cost: number
  build: () => Itinerary
}

function finish(legs: TripLeg[]): Itinerary {
  const buses = legs.filter((leg): leg is BusLeg => leg.kind === 'bus')
  const walks = legs.filter((leg): leg is WalkLeg => leg.kind === 'walk')
  const transfers = Math.max(0, buses.length - 1)
  return {
    legs,
    transfers,
    totalMinutes:
      legs.reduce((sum, leg) => sum + leg.minutes, 0) + buses.length * BUS_WAIT_MINUTES,
    walkMeters: walks.reduce((sum, leg) => sum + leg.meters, 0),
  }
}

/**
 * Descarta opciones que no convienen: las que tienen más transbordos sin ser más
 * rápidas que otra, y las que tardan mucho más que la mejor.
 */
function pickOptions(all: Itinerary[]): Itinerary[] {
  const useful = all.filter(
    (option) =>
      !all.some(
        (other) =>
          other.transfers < option.transfers && other.totalMinutes <= option.totalMinutes
      )
  )
  useful.sort((a, b) => a.totalMinutes - b.totalMinutes || a.transfers - b.transfers)
  const fastest = useful[0]?.totalMinutes ?? 0
  return useful
    .filter((option) => option.totalMinutes <= fastest + MAX_EXTRA_MINUTES)
    .slice(0, MAX_OPTIONS)
}

function keepBest(best: Map<string, Candidate>, candidate: Candidate) {
  const current = best.get(candidate.key)
  if (!current || candidate.cost < current.cost) best.set(candidate.key, candidate)
}

/**
 * Arma hasta tres opciones para ir de `origin` a `destination` con las rutas dadas:
 * a pie, en un bus directo o con un transbordo (bajar, caminar a otra parada y
 * tomar otra ruta). Ordena por tiempo total estimado.
 */
export function planItineraries(
  network: NetworkRoute[],
  origin: NamedPoint,
  destination: NamedPoint
): PlanResult {
  const routes = network.filter((r) => r.stops.length > 1 && r.route.path.length > 1).map(indexRoute)
  const access = new Map(routes.map((r) => [r, stopsNear(r, origin, MAX_WALK_METERS)]))
  const egress = new Map(routes.map((r) => [r, stopsNear(r, destination, MAX_WALK_METERS)]))
  const best = new Map<string, Candidate>()

  const straight = haversineMeters(origin.lat, origin.lng, destination.lat, destination.lng)
  if (straight <= MAX_WALK_METERS) {
    keepBest(best, {
      key: 'walk',
      cost: walkTime(straight),
      build: () => finish([walkLeg(origin, destination, straight)]),
    })
  }

  for (const route of routes) {
    for (const board of access.get(route) ?? []) {
      for (const alight of egress.get(route) ?? []) {
        if (!rides(board.at, alight.at)) continue
        const ride = alight.at.progress - board.at.progress
        keepBest(best, {
          key: `${route.source.route.id}`,
          cost:
            walkTime(board.meters) +
            BUS_WAIT_MINUTES +
            ride / BUS_METERS_PER_MINUTE +
            walkTime(alight.meters),
          build: () =>
            finish([
              walkLeg(origin, asPoint(board.at.stop), board.meters),
              busLeg(route, board.at, alight.at),
              walkLeg(asPoint(alight.at.stop), destination, alight.meters),
            ]),
        })
      }
    }
  }

  for (const first of routes) {
    const boards = access.get(first) ?? []
    if (boards.length === 0) continue
    for (const second of routes) {
      if (second === first || second.source.route.name === first.source.route.name) continue
      const alights = egress.get(second) ?? []
      if (alights.length === 0) continue
      const transfers = first.stops.map((drop) => ({
        drop,
        pickups: stopsNear(second, drop.stop, MAX_TRANSFER_WALK_METERS),
      }))
      for (const board of boards) {
        for (const { drop, pickups } of transfers) {
          if (pickups.length === 0 || !rides(board.at, drop)) continue
          const firstCost =
            walkTime(board.meters) +
            BUS_WAIT_MINUTES +
            (drop.progress - board.at.progress) / BUS_METERS_PER_MINUTE
          for (const pickup of pickups) {
            for (const alight of alights) {
              if (!rides(pickup.at, alight.at)) continue
              const cost =
                firstCost +
                walkTime(pickup.meters) +
                BUS_WAIT_MINUTES +
                (alight.at.progress - pickup.at.progress) / BUS_METERS_PER_MINUTE +
                walkTime(alight.meters)
              keepBest(best, {
                key: `${first.source.route.id}>${second.source.route.id}`,
                cost,
                build: () =>
                  finish([
                    walkLeg(origin, asPoint(board.at.stop), board.meters),
                    busLeg(first, board.at, drop),
                    walkLeg(asPoint(drop.stop), asPoint(pickup.at.stop), pickup.meters),
                    busLeg(second, pickup.at, alight.at),
                    walkLeg(asPoint(alight.at.stop), destination, alight.meters),
                  ]),
              })
            }
          }
        }
      }
    }
  }

  const options = pickOptions([...best.values()].map((candidate) => candidate.build()))

  if (options.length > 0) return { options, failure: null }
  const anyAccess = [...access.values()].some((near) => near.length > 0)
  const anyEgress = [...egress.values()].some((near) => near.length > 0)
  return {
    options,
    failure: !anyAccess ? 'origin_far' : !anyEgress ? 'destination_far' : 'no_connection',
  }
}
