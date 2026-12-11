import { useMemo, useRef, useState } from 'react'
import {
  estimateArrival,
  getSignalStatus,
  haversineMeters,
  pickRelevantStop,
  planTripToDestination,
  STALE_EFFECTIVE_SECONDS,
  walkMinutes,
} from '../lib/transit'
import type { RealtimeConnectionState } from '../hooks/useTransitData'
import type {
  DestinationRow,
  EtaEstimate,
  RouteRow,
  StopRow,
  VehicleRow,
  VehicleStatusRow,
} from '../types/transit'
import { TransitMap } from './TransitMap'

interface PassengerViewProps {
  route: RouteRow | null
  stops: StopRow[]
  destinations: DestinationRow[]
  vehicle: VehicleRow | null
  vehicleStatus: VehicleStatusRow | null
  realtimeState: RealtimeConnectionState
  nowMs: number
}

interface LatLng {
  lat: number
  lng: number
}

function EtaHeadline({ eta }: { eta: EtaEstimate }) {
  switch (eta.status) {
    case 'en_route':
      return <p className="eta-big">En {eta.etaMinutes} min</p>
    case 'arriving':
      return <p className="eta-big">Llegando</p>
    case 'passed':
      return <p className="eta-big eta-big--muted">El micro ya pasó esta parada</p>
    default:
      return <p className="eta-big eta-big--muted">Sin estimación</p>
  }
}

function etaDetail(eta: EtaEstimate): string {
  if (eta.status === 'inactive') return 'El micro está detenido o sin señal activa.'
  if (eta.status === 'stale') {
    return `Señal caducada hace ${eta.ageSeconds} s (límite ${STALE_EFFECTIVE_SECONDS} s).`
  }
  const base = `Última señal hace ${eta.ageSeconds} s`
  if (eta.status === 'en_route' && eta.distanceMeters != null) {
    const stopsText =
      eta.stopsRemaining === 1 ? '1 parada' : `${eta.stopsRemaining} paradas`
    return `${base} · a ~${eta.distanceMeters} m (${stopsText})`
  }
  if (eta.status === 'arriving') return `${base} · a ~${eta.distanceMeters} m`
  return base
}

export function PassengerView({
  route,
  stops,
  destinations,
  vehicle,
  vehicleStatus,
  realtimeState,
  nowMs,
}: PassengerViewProps) {
  const [manualStopId, setManualStopId] = useState<number | null>(null)
  const [userPosition, setUserPosition] = useState<LatLng | null>(null)
  const [selectedDestId, setSelectedDestId] = useState<number | ''>('')
  const [destOpen, setDestOpen] = useState(false)
  const [listOpen, setListOpen] = useState(false)
  const [geoMessage, setGeoMessage] = useState<string | null>(null)
  const [geoBusy, setGeoBusy] = useState(false)
  const etaRef = useRef<HTMLDivElement | null>(null)

  const signal = useMemo(
    () => getSignalStatus(vehicleStatus, nowMs),
    [vehicleStatus, nowMs]
  )

  const busPosition = useMemo<LatLng | null>(() => {
    if (signal.state === 'inactive') return null
    if (vehicleStatus?.lat == null || vehicleStatus?.lng == null) return null
    return { lat: vehicleStatus.lat, lng: vehicleStatus.lng }
  }, [signal.state, vehicleStatus?.lat, vehicleStatus?.lng])

  const autoStop = useMemo(
    () => pickRelevantStop(route?.path ?? [], stops, busPosition, userPosition),
    [route, stops, busPosition, userPosition]
  )

  const activeStop = useMemo(() => {
    if (manualStopId != null) {
      return stops.find((s) => s.id === manualStopId) ?? autoStop
    }
    return autoStop
  }, [stops, manualStopId, autoStop])

  const selectedDestination = useMemo(() => {
    if (selectedDestId === '') return null
    return destinations.find((d) => d.id === selectedDestId) ?? null
  }, [destinations, selectedDestId])

  const eta = useMemo(
    () => estimateArrival(route?.path ?? [], stops, activeStop, vehicleStatus, nowMs),
    [route, stops, activeStop, vehicleStatus, nowMs]
  )

  const tripPlan = useMemo(() => {
    if (!activeStop || !selectedDestination) return null
    return planTripToDestination(stops, activeStop, selectedDestination)
  }, [stops, activeStop, selectedDestination])

  const walkToBoarding = useMemo(() => {
    if (!userPosition || !activeStop) return null
    return Math.round(
      haversineMeters(userPosition.lat, userPosition.lng, activeStop.lat, activeStop.lng)
    )
  }, [userPosition, activeStop])

  const isSimulated =
    Boolean(vehicleStatus?.is_active) &&
    signal.state === 'live' &&
    vehicleStatus?.source === 'sim'

  const handleUseMyLocation = () => {
    if (!('geolocation' in navigator)) {
      setGeoMessage('Tu navegador no permite geolocalización.')
      return
    }
    setGeoBusy(true)
    setGeoMessage(null)

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeoBusy(false)
        setManualStopId(null)
        setUserPosition({ lat: pos.coords.latitude, lng: pos.coords.longitude })
      },
      (err) => {
        setGeoBusy(false)
        setGeoMessage(`No pudimos leer tu ubicación: ${err.message}`)
      },
      { enableHighAccuracy: true, timeout: 8000 }
    )
  }

  const pickStopFromList = (stopId: number) => {
    setManualStopId(stopId)
    setListOpen(false)
  }

  const stopModeText = manualStopId != null
    ? 'Parada elegida por vos'
    : userPosition
      ? 'Tu parada más cercana por donde viene el micro'
      : 'Próxima parada del micro'

  return (
    <section className="stack passenger">
      <div className="eyebrow-block">
        <span className="eyebrow">02 / PARADAS</span>
        <h2 className="page-title">Mapa</h2>
        <p className="muted">Te mostramos la parada que te sirve.</p>
      </div>

      <div className="dest-card">
        <button
          type="button"
          className="dest-card__toggle"
          onClick={() => setDestOpen((v) => !v)}
          aria-expanded={destOpen}
        >
          <span>
            <strong>¿A dónde vas?</strong>
            <span className="dest-card__hint">
              {selectedDestination?.name ??
                (destinations[0] ? `Probá con ${destinations[0].name}` : 'Elegí un destino')}
            </span>
          </span>
          {selectedDestination ? (
            <span className="dest-card__change">Cambiar</span>
          ) : (
            <span className={`chevron ${destOpen ? 'chevron--open' : ''}`} aria-hidden="true">
              ›
            </span>
          )}
        </button>

        {destOpen && (
          <label className="field dest-card__field">
            <span className="sr-only">Destino</span>
            <select
              value={selectedDestId}
              onChange={(e) => {
                setSelectedDestId(e.target.value === '' ? '' : Number(e.target.value))
                setDestOpen(false)
              }}
            >
              <option value="">Elegí un destino...</option>
              {destinations.map((dest) => (
                <option key={dest.id} value={dest.id}>
                  {dest.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <div className="chip-row">
        <span className="chip-box chip-box--route">{route?.name ?? '—'}</span>
        <span className="chip-box">{route?.direction ?? '—'}</span>
      </div>

      <TransitMap
        route={route}
        vehicle={vehicle}
        vehicleStatus={vehicleStatus}
        signalState={signal.state}
        boardingStop={activeStop}
        alightingStop={tripPlan?.valid ? tripPlan.alightingStop : null}
        selectedDestination={selectedDestination}
        userPosition={userPosition}
        simulated={isSimulated}
      />

      {userPosition ? (
        <p className="gps-bar">GPS activo · podés cambiar de parada</p>
      ) : (
        <button
          type="button"
          className="gps-bar gps-bar--action"
          onClick={handleUseMyLocation}
          disabled={geoBusy || stops.length === 0}
        >
          {geoBusy ? 'Buscando tu ubicación...' : 'Usar mi ubicación para elegir parada'}
        </button>
      )}
      {geoMessage && <p className="muted small">{geoMessage}</p>}

      <div className="row-actions">
        <button
          type="button"
          className="btn-outline"
          onClick={() => setListOpen((v) => !v)}
          aria-expanded={listOpen}
          disabled={stops.length === 0}
        >
          Lista de paradas
        </button>
        {manualStopId != null && (
          <button type="button" className="link-btn" onClick={() => setManualStopId(null)}>
            Volver a automática
          </button>
        )}
      </div>

      {listOpen && (
        <ul className="stop-list" aria-label="Paradas de la ruta">
          {stops.map((stop) => (
            <li key={stop.id}>
              <button
                type="button"
                className={`stop-list__item ${stop.id === activeStop?.id ? 'stop-list__item--active' : ''}`}
                onClick={() => pickStopFromList(stop.id)}
              >
                <span className="stop-list__seq">{stop.seq}</span>
                {stop.name}
              </button>
            </li>
          ))}
        </ul>
      )}

      {tripPlan?.valid && (
        <div className="trip-card">
          <span className="trip-card__tag">RUTA DIRECTA</span>
          <h3 className="trip-card__title">
            {route?.name} · {route?.direction}
          </h3>
          <ul className="trip-card__steps">
            <li>
              <strong>Subí en {tripPlan.boardingStop.name}</strong>
              <span>
                {walkToBoarding != null
                  ? `${walkToBoarding} m a pie · ${walkMinutes(walkToBoarding)} min desde tu zona`
                  : 'Tu parada según por dónde viene el micro'}
              </span>
            </li>
            <li>
              <strong>Bajá en {tripPlan.alightingStop.name}</strong>
              <span>
                {tripPlan.walkMeters} m a pie · {walkMinutes(tripPlan.walkMeters)} min hasta{' '}
                {tripPlan.destination.name}
              </span>
            </li>
          </ul>
          <button
            type="button"
            className="btn btn--primary trip-card__cta"
            onClick={() => etaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
          >
            Ver llegada <span aria-hidden="true">→</span>
          </button>
        </div>
      )}

      {tripPlan && !tripPlan.valid && (
        <div className="alert alert--warn" role="status">
          <strong>Sin combinación válida en este sentido</strong>
          <p className="small">
            La parada de bajada tiene que venir después de tu parada de subida.
          </p>
        </div>
      )}

      <div
        ref={etaRef}
        className={`eta-card eta-card--${eta.status}`}
        aria-live="polite"
      >
        <div className="eta-card__meta">
          <strong>{route?.name ?? '—'}</strong>
          <span>{route?.direction ?? '—'}</span>
          <strong className="eta-card__stop">{activeStop?.name ?? '—'}</strong>
        </div>
        <EtaHeadline eta={eta} />
        <p className="muted small">{etaDetail(eta)}</p>
        <p className="eta-card__mode">
          {stopModeText} · {vehicle?.public_label ?? 'Micro'}
          {isSimulated ? ' · datos simulados' : ''}
        </p>
      </div>

      <p className="muted small">
        Recorrido y distancias aproximados · Realtime:{' '}
        {realtimeState === 'subscribed'
          ? 'conectado'
          : realtimeState === 'error'
            ? 'error de conexión'
            : 'conectando...'}
      </p>
    </section>
  )
}
