import { useMemo, useState } from 'react'
import {
  estimateArrival,
  filterPlaces,
  findNearestStop,
  getSignalStatus,
  planTripToDestination,
  STALE_EFFECTIVE_SECONDS,
} from '../lib/transit'
import type { RealtimeConnectionState } from '../hooks/useTransitData'
import type {
  DestinationRow,
  PlaceSearchResult,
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
  selectedStopId: number | null
  onSelectStop: (stop: StopRow) => void
  isFav: (stopId: number, routeId: number) => boolean
  onToggleFav: (stop: StopRow) => void
}

export function PassengerView({
  route,
  stops,
  destinations,
  vehicle,
  vehicleStatus,
  realtimeState,
  nowMs,
  selectedStopId,
  onSelectStop,
  isFav,
  onToggleFav,
}: PassengerViewProps) {
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedPlace, setSelectedPlace] = useState<PlaceSearchResult | null>(null)
  const [geoMessage, setGeoMessage] = useState<string | null>(null)
  const [geoBusy, setGeoBusy] = useState(false)

  const activeStop = useMemo(() => {
    if (stops.length === 0) return null
    return stops.find((s) => s.id === selectedStopId) ?? stops[0]
  }, [stops, selectedStopId])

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

  const filteredPlaces = useMemo(
    () => filterPlaces(destinations, stops, searchQuery),
    [destinations, stops, searchQuery]
  )

  const tripPlan = useMemo(() => {
    if (!activeStop || !selectedPlace) return null
    return planTripToDestination(stops, activeStop, {
      id: selectedPlace.id,
      name: selectedPlace.name,
      lat: selectedPlace.lat,
      lng: selectedPlace.lng,
    })
  }, [stops, activeStop, selectedPlace])

  const showSimulatedBanner =
    Boolean(vehicleStatus?.is_active) &&
    signal.state === 'live' &&
    vehicleStatus?.source === 'sim'

  const activeIsFavorite = activeStop
    ? isFav(activeStop.id, activeStop.route_id)
    : false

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
        onSelectStop(nearest.stop)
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
      <div className="eyebrow-block">
        <span className="eyebrow">02 / PARADAS</span>
        <h2 className="page-title">Mapa</h2>
        <p className="muted">Tocá una parada para ver su llegada.</p>
      </div>

      <div className="card stack">
        <div className="row-between">
          <div>
            <h3>{route?.name ?? '—'}</h3>
            <p className="muted">
              {route?.direction ?? '—'} · {vehicle?.public_label ?? '—'}
            </p>
          </div>
          <div className="header-badges">
            {showSimulatedBanner && (
              <span className="pill pill--sim">Datos simulados</span>
            )}
            {activeStop && (
              <button
                type="button"
                className={`star-btn ${activeIsFavorite ? 'star-btn--active' : ''}`}
                aria-pressed={activeIsFavorite}
                aria-label={
                  activeIsFavorite
                    ? `Quitar ${activeStop.name} de favoritas`
                    : `Guardar ${activeStop.name} en favoritas`
                }
                onClick={() => onToggleFav(activeStop)}
              >
                {activeIsFavorite ? '★' : '☆'}
              </button>
            )}
          </div>
        </div>

        <div className="stop-picker">
          <label className="field">
            <span>Parada de subida</span>
            <select
              value={activeStop?.id ?? ''}
              onChange={(e) => {
                const chosen = stops.find((s) => s.id === Number(e.target.value))
                if (chosen) onSelectStop(chosen)
              }}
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
          {(eta.status === 'inactive' || eta.status === 'stale') && (
            <>
              <p className="eta-main">Sin estimación</p>
              <p className="muted">
                {eta.status === 'stale'
                  ? `Señal caducada hace ${eta.ageSeconds} s (límite ${STALE_EFFECTIVE_SECONDS} s).`
                  : 'El micro está detenido o sin señal activa.'}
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
                Última señal hace {eta.ageSeconds} s ({route?.direction}).
              </p>
            </>
          )}

          {eta.status === 'en_route' && (
            <>
              <p className="eta-main">En {eta.etaMinutes} min</p>
              <p className="muted">
                A ~{eta.distanceMeters} m ({eta.stopsRemaining}{' '}
                {eta.stopsRemaining === 1 ? 'parada' : 'paradas'}) · última señal hace{' '}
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

      <TransitMap
        route={route}
        stops={stops}
        vehicle={vehicle}
        vehicleStatus={vehicleStatus}
        signalState={signal.state}
        selectedStopId={activeStop?.id ?? null}
        alightingStopId={tripPlan?.valid ? tripPlan.alightingStop.id : null}
        selectedDestination={selectedPlace}
      />

      <div className="card stack">
        <h3>¿A dónde vas?</h3>
        <label className="field">
          <span>Buscá un destino o parada</span>
          <input
            type="search"
            placeholder="Escribí un lugar o parada..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value)
              if (e.target.value.trim() === '') {
                setSelectedPlace(null)
              }
            }}
          />
        </label>

        {filteredPlaces.length === 0 ? (
          <p className="muted" role="status">
            No encontramos ese lugar en esta ruta
          </p>
        ) : (
          <div className="search-results" role="listbox" aria-label="Lugares en esta ruta">
            {filteredPlaces.map((place) => {
              const isSelected =
                selectedPlace?.kind === place.kind && selectedPlace?.id === place.id
              return (
                <button
                  key={`${place.kind}-${place.id}`}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  className={`search-result-btn ${
                    isSelected ? 'search-result-btn--selected' : ''
                  }`}
                  onClick={() => setSelectedPlace(place)}
                >
                  <span>{place.name}</span>
                  <span className="place-tag">
                    {place.kind === 'destination' ? 'Destino' : 'Parada'}
                  </span>
                </button>
              )
            })}
          </div>
        )}

        {tripPlan && (
          <div
            className={`alert ${tripPlan.valid ? 'alert--ok' : 'alert--warn'}`}
            role="status"
          >
            {tripPlan.valid ? (
              tripPlan.reason
            ) : (
              <>
                <strong>Sin combinación válida en este sentido</strong>
                <p className="small">
                  La parada de bajada tiene que venir después de tu parada de subida.
                </p>
              </>
            )}
          </div>
        )}
      </div>
    </section>
  )
}
