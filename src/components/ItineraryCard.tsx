import {
  BUS_WAIT_MINUTES,
  MIN_WALK_TO_MENTION_METERS,
  type BusLeg,
  type Itinerary,
  type PlanResult,
  type TripLeg,
} from '../lib/tripPlanner'
import { MAX_WALK_METERS } from '../lib/transit'

interface ItineraryCardProps {
  result: PlanResult
  destinationName: string
  selectedIndex: number
  onSelect: (index: number) => void
  /** Ruta con micro en vivo; si el viaje empieza en ella se ofrece «Ver llegada». */
  liveRouteId: number | null
  onShowArrival: () => void
}

interface Step {
  title: string
  detail: string
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

function tagFor(option: Itinerary): string {
  if (option.transfers > 0) return `CON ${plural(option.transfers, 'TRANSBORDO', 'TRANSBORDOS')}`
  return option.legs.some((leg) => leg.kind === 'bus') ? 'RUTA DIRECTA' : 'A PIE'
}

function walkStep(leg: TripLeg & { kind: 'walk' }, position: 'start' | 'transfer' | 'end', nextBus?: BusLeg): Step | null {
  const short = leg.meters < MIN_WALK_TO_MENTION_METERS
  if (position === 'start') {
    if (short) return null
    return { title: `Caminá ${leg.meters} m hasta ${leg.to.name}`, detail: `${leg.minutes} min a pie` }
  }
  if (position === 'transfer') {
    const target = nextBus ? `la parada de la ${nextBus.route.name}` : leg.to.name
    return short
      ? { title: 'Cambiá de bus en la misma parada', detail: leg.to.name }
      : { title: `Transbordo: caminá ${leg.meters} m hasta ${target}`, detail: `${leg.to.name} · ${leg.minutes} min a pie` }
  }
  return short
    ? { title: `Llegás a ${leg.to.name}`, detail: 'Queda junto a la parada' }
    : { title: `Caminá ${leg.meters} m hasta ${leg.to.name}`, detail: `${leg.minutes} min a pie` }
}

function stepsFor(option: Itinerary): Step[] {
  const steps: Step[] = []
  option.legs.forEach((leg, index) => {
    if (leg.kind === 'bus') {
      steps.push({
        title: `Tomá la ${leg.route.name} · ${leg.route.direction}`,
        detail: `Subí en ${leg.board.name}`,
      })
      steps.push({
        title: `Bajá en ${leg.alight.name}`,
        detail: `${plural(leg.stopsCount, 'parada', 'paradas')} · ~${leg.minutes} min en bus`,
      })
      return
    }
    const position = index === 0 ? (option.legs.length === 1 ? 'end' : 'start') : index === option.legs.length - 1 ? 'end' : 'transfer'
    const next = option.legs[index + 1]
    const step = walkStep(leg, position, next?.kind === 'bus' ? next : undefined)
    if (step) steps.push(step)
  })
  return steps
}

function summary(option: Itinerary): string {
  const buses = option.legs.filter((leg): leg is BusLeg => leg.kind === 'bus')
  const names = buses.length > 0 ? buses.map((leg) => leg.route.name).join(' → ') : 'A pie'
  return `${names} · ~${option.totalMinutes} min`
}

const FAILURE_TEXT: Record<NonNullable<PlanResult['failure']>, { title: string; body: string }> = {
  origin_far: {
    title: 'No hay paradas cerca de tu punto de partida',
    body: `Ninguna parada de las rutas cargadas queda a menos de ${MAX_WALK_METERS} m. Usá tu ubicación o elegí otra parada.`,
  },
  destination_far: {
    title: 'Queda lejos de las rutas cargadas',
    body: `Ninguna parada queda a menos de ${MAX_WALK_METERS} m de ese lugar.`,
  },
  no_connection: {
    title: 'No encontramos cómo llegar',
    body: 'Con las rutas cargadas no hay un bus directo ni con un transbordo en el sentido en que circulan.',
  },
}

export function ItineraryCard({
  result,
  destinationName,
  selectedIndex,
  onSelect,
  liveRouteId,
  onShowArrival,
}: ItineraryCardProps) {
  const option = result.options[selectedIndex] ?? result.options[0]

  if (!option) {
    const text = FAILURE_TEXT[result.failure ?? 'no_connection']
    return (
      <div className="alert alert--warn" role="status">
        <strong>{text.title}</strong>
        <p className="small">{text.body}</p>
      </div>
    )
  }

  const buses = option.legs.filter((leg): leg is BusLeg => leg.kind === 'bus')
  const usesTestRoutes = buses.some((leg) => leg.test)
  const startsOnLiveRoute = buses[0]?.route.id === liveRouteId

  return (
    <div className="trip-card" aria-live="polite">
      <div className="trip-card__tags">
        <span className="trip-card__tag">{tagFor(option)}</span>
        {usesTestRoutes && <span className="trip-card__tag trip-card__tag--test">DATOS DE PRUEBA</span>}
      </div>
      <h3 className="trip-card__title">
        ~{option.totalMinutes} min a {destinationName}
      </h3>
      <ol className="trip-card__steps">
        {stepsFor(option).map((step, i) => (
          <li key={i}>
            <strong>{step.title}</strong>
            <span>{step.detail}</span>
          </li>
        ))}
      </ol>

      {result.options.length > 1 && (
        <div className="trip-card__options" role="group" aria-label="Otras opciones">
          <span className="muted small">Opciones</span>
          {result.options.map((other, i) => (
            <button
              key={i}
              type="button"
              className={`search-result-btn ${i === selectedIndex ? 'search-result-btn--selected' : ''}`}
              aria-pressed={i === selectedIndex}
              onClick={() => onSelect(i)}
            >
              <span>{summary(other)}</span>
              <span className="place-tag">{tagFor(other).toLowerCase()}</span>
            </button>
          ))}
        </div>
      )}

      <p className="muted small">
        Tiempo estimado con ~{BUS_WAIT_MINUTES} min de espera por bus.
        {usesTestRoutes &&
          ' Las rutas de prueba usan recorridos aproximados del VMT y no son el servicio vigente.'}
      </p>

      {startsOnLiveRoute && (
        <button type="button" className="btn btn--primary trip-card__cta" onClick={onShowArrival}>
          Ver llegada <span aria-hidden="true">→</span>
        </button>
      )}
    </div>
  )
}
