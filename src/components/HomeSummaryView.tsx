import { useMemo } from 'react'
import { sortFavoritasByUses } from '../hooks/useFavoritas'
import {
  estimateArrival,
  formatEtaShort,
  formatNextBusLabel,
  formatRouteLabel,
  getSignalStatus,
} from '../lib/transit'
import type {
  FavoritaItem,
  RouteRow,
  StopRow,
  VehicleRow,
  VehicleStatusRow,
} from '../types/transit'
import { TransitMap } from './TransitMap'

interface HomeSummaryViewProps {
  route: RouteRow | null
  stops: StopRow[]
  vehicle: VehicleRow | null
  vehicleStatus: VehicleStatusRow | null
  nowMs: number
  favoritas: FavoritaItem[]
  onOpenFavorite: (stop: StopRow) => void
  onGoToMap: () => void
}

export function HomeSummaryView({
  route,
  stops,
  vehicle,
  vehicleStatus,
  nowMs,
  favoritas,
  onOpenFavorite,
  onGoToMap,
}: HomeSummaryViewProps) {
  const signal = useMemo(
    () => getSignalStatus(vehicleStatus, nowMs),
    [vehicleStatus, nowMs]
  )

  const resolvedFavorites = useMemo(() => {
    const sorted = sortFavoritasByUses(favoritas)
    return sorted
      .map((fav) => {
        const stop = stops.find(
          (s) => s.id === fav.stop_id && s.route_id === fav.route_id
        )
        if (!stop) return null
        const eta = estimateArrival(
          route?.path ?? [],
          stops,
          stop,
          vehicleStatus,
          nowMs
        )
        return { fav, stop, eta }
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
  }, [favoritas, stops, route, vehicleStatus, nowMs])

  const favoriteStops = useMemo(
    () => resolvedFavorites.map((entry) => entry.stop),
    [resolvedFavorites]
  )

  const primary = resolvedFavorites[0] ?? null
  const rest = resolvedFavorites.slice(1)
  const routeLabel = route ? formatRouteLabel(route.name) : '—'
  const showSimulatedBanner =
    Boolean(vehicleStatus?.is_active) &&
    signal.state === 'live' &&
    vehicleStatus?.source === 'sim'

  return (
    <section className="stack">
      <div className="eyebrow-block">
        <span className="eyebrow">01 / TUS RUTAS</span>
        <h2 className="page-title">Favoritas</h2>
        <p className="muted">Consultá cuándo pasa tu micro.</p>
      </div>

      <TransitMap
        variant="mini"
        route={route}
        stops={favoriteStops}
        vehicle={vehicle}
        vehicleStatus={vehicleStatus}
        signalState={signal.state}
        selectedStopId={primary?.stop.id ?? null}
      />

      {!primary ? (
        <div className="card stack">
          <p className="eta-main">Todavía no tenés favoritas</p>
          <p className="muted">
            Marcá una parada con la estrella en el Mapa para ver su llegada aquí.
          </p>
          <button
            type="button"
            className="btn btn--primary"
            onClick={onGoToMap}
          >
            Ir al mapa
          </button>
        </div>
      ) : (
        <>
          <button
            type="button"
            className="fav-hero-card"
            onClick={() => onOpenFavorite(primary.stop)}
          >
            <div className="row-between">
              <span className="eyebrow">PRÓXIMA LLEGADA</span>
              {showSimulatedBanner && (
                <span className="pill pill--sim">Datos simulados</span>
              )}
            </div>
            <p className="fav-hero-summary">
              {routeLabel} · {primary.stop.name} · {formatEtaShort(primary.eta)}
            </p>
            <p className="muted small">
              {primary.eta.status === 'en_route' && primary.eta.distanceMeters != null
                ? `A ~${primary.eta.distanceMeters} m · última señal hace ${primary.eta.ageSeconds} s`
                : 'Tocá para abrir esta parada en el Mapa'}
            </p>
          </button>

          {rest.length > 0 && (
            <div className="stack" aria-label="Otras paradas favoritas">
              {rest.map(({ fav, stop, eta }) => (
                <button
                  key={`${fav.route_id}-${fav.stop_id}`}
                  type="button"
                  className="fav-row-card"
                  onClick={() => onOpenFavorite(stop)}
                >
                  <div className="fav-row-text">
                    <span className="fav-row-title">
                      {routeLabel} · {stop.name}
                    </span>
                    <span className="muted small">{formatNextBusLabel(eta)}</span>
                  </div>
                  <span className="fav-row-chevron" aria-hidden="true">
                    ›
                  </span>
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  )
}
