import { useMemo, useState } from 'react'
import {
  estimateArrival,
  findNearestStop,
  getSignalStatus,
  planTripToDestination,
  STALE_EFFECTIVE_SECONDS,
} from '../lib/transit'
import type { RealtimeConnectionState } from '../hooks/useTransitData'
import type {
  DestinationRow,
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

function formatSignalLabel(
  state: 'live' | 'stale' | 'inactive',
  source: 'gps' | 'sim' | undefined
): string {
  if (state === 'inactive') return 'Sin servicio activo'
  if (state === 'stale') return 'Señal caducada'
  return source === 'sim' ? 'En vivo · Simulador' : 'En vivo · GPS'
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
  const [selectedStopId, setSelectedStopId] = useState<number | null>(
    () => stops[0]?.id ?? null
  )
  const [selectedDestId, setSelectedDestId] = useState<number | ''>('')
  const [geoMessage, setGeoMessage] = useState<string | null>(null)
  const [geoBusy, setGeoBusy] = useState(false)

  const activeStop = useMemo(() => {
    if (stops.length === 0) return null
    return stops.find((s) => s.id === selectedStopId) ?? stops[0]
  }, [stops, selectedStopId])

  const selectedDestination = useMemo(() => {
    if (selectedDestId === '') return null
    return destinations.find((d) => d.id === selectedDestId) ?? null
  }, [destinations, selectedDestId])

  const signal = useMemo(
    () => getSignalStatus(vehicleStatus, nowMs),
    [vehicleStatus, nowMs]
  )

  const eta = useMemo(
    () =>
      estimateArrival(
        route?.path ?? [],
        stops,
        activeStop,
        vehicleStatus,
        nowMs
      ),
    [route, stops, activeStop, vehicleStatus, nowMs]
  )

  const tripPlan = useMemo(() => {
    if (!activeStop || !selectedDestination) return null
    return planTripToDestination(stops, activeStop, selectedDestination)
  }, [stops, activeStop, selectedDestination])

  const handleUseMyLocation = () => {
    if (!('geolocation' in navigator)) {
      setGeoMessage('Tu navegador no permite geolocalización.')
      return
    }
    setGeoBusy(true)
    setGeoMessage(null)

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nearest = findNearestStop(
          stops,
          pos.coords.latitude,
          pos.coords.longitude
        )
        setGeoBusy(false)
        if (!nearest) {
          setGeoMessage('No hay paradas cargadas.')
          return
        }
        setSelectedStopId(nearest.stop.id)
        setGeoMessage(
          `Parada más cercana: ${nearest.stop.name} (~${nearest.distanceMeters} m, solo en tu dispositivo).`
        )
      },
      (err) => {
        setGeoBusy(false)
        setGeoMessage(`No pudimos leer tu ubicación: ${err.message}`)
      },
      { enableHighAccuracy: true, timeout: 8000 }
    )
  }

  return (
    <section className="stack">
      <div className="card stack">
        <div className="row-between">
          <div>
            <h2>{route?.name ?? 'Ruta'}</h2>
            <p className="muted">
              Sentido: <strong>{route?.direction ?? '—'}</strong> ·{' '}
              {vehicle?.public_label ?? 'Micro 1'}
            </p>
          </div>
          <span className={`pill pill--${signal.state}`}>
            {formatSignalLabel(signal.state, vehicleStatus?.source)}
          </span>
        </div>

        <div className="stop-picker">
          <label className="field">
            <span>Tu parada de subida</span>
            <select
              value={activeStop?.id ?? ''}
              onChange={(e) => setSelectedStopId(Number(e.target.value))}
              disabled={stops.length === 0}
            >
              {stops.map((stop) => (
                <option key={stop.id} value={stop.id}>
                  #{stop.seq} — {stop.name}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            className="btn btn--secondary"
            onClick={handleUseMyLocation}
            disabled={geoBusy || stops.length === 0}
          >
            {geoBusy ? 'Buscando...' : 'Parada más cercana'}
          </button>
        </div>

        {geoMessage && <p className="muted small">{geoMessage}</p>}

        <div className={`eta-box eta-box--${eta.status}`} aria-live="polite">
          {eta.status === 'inactive' && (
            <>
              <p className="eta-main">El micro aún no está en ruta</p>
              <p className="muted">
                Cuando el motorista active GPS o simulador, lo verás aquí en tiempo real.
              </p>
            </>
          )}

          {eta.status === 'stale' && (
            <>
              <p className="eta-main">Señal caducada (hace {eta.ageSeconds} s)</p>
              <p className="muted">
                No se recibió señal en los últimos {STALE_EFFECTIVE_SECONDS} s; no mostramos un ETA engañoso.
              </p>
            </>
          )}

          {eta.status === 'arriving' && (
            <>
              <p className="eta-main">Llegando ahora (~{eta.distanceMeters} m)</p>
              <p className="muted">Última señal hace {eta.ageSeconds} s.</p>
            </>
          )}

          {eta.status === 'passed' && (
            <>
              <p className="eta-main">El micro ya pasó por esta parada</p>
              <p className="muted">
                Última señal hace {eta.ageSeconds} s en sentido {route?.direction}.
              </p>
            </>
          )}

          {eta.status === 'en_route' && (
            <>
              <p className="eta-main">Falta aprox. {eta.etaMinutes} min</p>
              <p className="muted">
                A ~{eta.distanceMeters} m ({eta.stopsRemaining}{' '}
                {eta.stopsRemaining === 1 ? 'parada' : 'paradas'}) · señal hace{' '}
                {eta.ageSeconds} s.
              </p>
            </>
          )}
        </div>

        <p className="muted small">
          Realtime:{' '}
          {realtimeState === 'subscribed'
            ? 'conectado'
            : realtimeState === 'error'
              ? 'error de conexión'
              : 'conectando...'}
        </p>
      </div>

      <div className="card stack">
        <h2>¿A dónde vas?</h2>
        <label className="field">
          <span>Elegí un destino</span>
          <select
            value={selectedDestId}
            onChange={(e) =>
              setSelectedDestId(e.target.value === '' ? '' : Number(e.target.value))
            }
          >
            <option value="">Elegí un destino...</option>
            {destinations.map((dest) => (
              <option key={dest.id} value={dest.id}>
                {dest.name}
              </option>
            ))}
          </select>
        </label>

        {tripPlan && (
          <div
            className={`alert ${tripPlan.valid ? 'alert--ok' : 'alert--warn'}`}
            role="status"
          >
            {tripPlan.reason}
          </div>
        )}
      </div>

      <TransitMap
        route={route}
        stops={stops}
        vehicle={vehicle}
        vehicleStatus={vehicleStatus}
        signalState={signal.state}
        selectedStopId={activeStop?.id ?? null}
        alightingStopId={tripPlan?.valid ? tripPlan.alightingStop.id : null}
        selectedDestination={selectedDestination}
      />
    </section>
  )
}
