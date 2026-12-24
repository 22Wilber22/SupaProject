import { Suspense, lazy, useCallback, useEffect, useState } from 'react'
import { HomeSummaryView } from './components/HomeSummaryView'
import { PassengerView } from './components/PassengerView'
import { ConnectionNotice } from './components/ConnectionNotice'
import { LegalLinks } from './components/LegalLinks'
import { ProfileView } from './components/ProfileView'

const DriverView = lazy(() => import('./components/DriverView'))
// El panel admin va en su propio archivo y solo se pide si Supabase dice que la sesión es admin.
const AdminView = lazy(() => import('./components/admin/AdminView'))
import { useFavoritas } from './hooks/useFavoritas'
import { useIsAdmin } from './hooks/useIsAdmin'
import { useScreenHistory } from './hooks/useScreenHistory'
import { useTransitData } from './hooks/useTransitData'
import { HOME_SCREEN, readTrip, withAppState, type PassengerTab } from './lib/screenHistory'
import { theme } from './lib/theme'
import type { PlaceSearchResult, StopRow } from './types/transit'

export function App() {
  const { screen, goTo } = useScreenHistory()
  const { mode, tab: passengerTab } = screen
  // Parada y destino arrancan desde esta pestaña, para que recargar no los borre.
  const [selectedStopId, setSelectedStopId] = useState<number | null>(
    () => readTrip(window.history.state).stopId
  )
  const [placeChoice, setPlaceChoice] = useState<{
    routeId: number
    place: PlaceSearchResult
  } | null>(() => readTrip(window.history.state).place)

  useEffect(() => {
    window.history.replaceState(
      withAppState(window.history.state, { stopId: selectedStopId, place: placeChoice }),
      ''
    )
  }, [screen, selectedStopId, placeChoice])

  const {
    loading,
    error,
    realtimeState,
    routes,
    route,
    stops,
    destinations,
    vehicles,
    vehicle,
    vehicleStatus,
    nowMs,
    reload,
    applyLocalStatus,
  } = useTransitData()

  const { favoritas, add, remove, isFav, registrarUso, clear } = useFavoritas()
  const isAdmin = useIsAdmin()

  // El panel admin no va en el historial: se abre encima de la pantalla actual y al salir se vuelve a ella.
  const [adminOpen, setAdminOpen] = useState(false)

  // Si la sesión deja de ser admin (p. ej. cerró sesión), se sale del panel.
  useEffect(() => {
    if (adminOpen && !isAdmin) setAdminOpen(false)
  }, [adminOpen, isAdmin])

  const isDriverMode = mode === 'driver'

  // El destino se guarda junto con su ruta: si la ruta cambia, deja de aplicar.
  const selectedPlace =
    placeChoice && route && placeChoice.routeId === route.id ? placeChoice.place : null

  const handleSelectPlace = useCallback(
    (place: PlaceSearchResult | null) => {
      setPlaceChoice(place && route ? { routeId: route.id, place } : null)
    },
    [route]
  )

  const handleSelectStop = useCallback(
    (stop: StopRow) => {
      setSelectedStopId(stop.id)
      registrarUso(stop.id, stop.route_id)
    },
    [registrarUso]
  )

  const showPassengerTab = useCallback(
    (tab: PassengerTab) => goTo({ mode: 'passenger', tab }),
    [goTo]
  )

  const handleResetStop = useCallback(() => setSelectedStopId(null), [])

  const handleOpenFavorite = useCallback(
    (stop: StopRow) => {
      handleSelectStop(stop)
      showPassengerTab('mapa')
    },
    [handleSelectStop, showPassengerTab]
  )

  const handleToggleFav = useCallback(
    (stop: StopRow) => {
      if (isFav(stop.id, stop.route_id)) {
        remove(stop.id, stop.route_id)
      } else {
        add(stop.id, stop.route_id)
      }
    },
    [isFav, remove, add]
  )

  if (adminOpen && isAdmin) {
    return (
      <Suspense fallback={<p className="muted" role="status">Cargando panel...</p>}>
        <AdminView onExit={() => setAdminOpen(false)} />
      </Suspense>
    )
  }

  return (
    <div className={`app-viewport ${isDriverMode ? 'app-viewport--dark' : ''}`}>
      <div className={`app-shell ${mode === 'passenger' ? 'app-shell--with-nav' : ''}`}>
        <header className="app-header">
          <div className="brand">
            <img src="/icons/icon.svg?v=3" alt="" width={44} height={44} />
            <div>
              <h1>¿Cuánto Falta?</h1>
              <p className="subtitle">SAN SALVADOR</p>
            </div>
          </div>

          <div className="header-actions">
            {isAdmin && (
              <button
                type="button"
                className={`back-link ${isDriverMode ? 'back-link--dark' : ''}`}
                onClick={() => setAdminOpen(true)}
              >
                Panel admin
              </button>
            )}
            {mode !== 'home' && (
              <button
                type="button"
                className={`back-link ${isDriverMode ? 'back-link--dark' : ''}`}
                aria-label="Volver a elegir rol"
                onClick={() => goTo(HOME_SCREEN)}
              >
                <span aria-hidden="true">‹</span> Roles
              </button>
            )}
          </div>
        </header>

        <main className="app-main">
          {mode === 'home' && (
            <section className="home-screen">
              <div className="home-copy">
                <h2>Tu micro viene.<br /><span>¿Cuánto falta?</span></h2>
                <p className="muted">Elegí tu parada y mirá en vivo cuánto falta para que llegue el micro.</p>
              </div>

              <div className="concept-preview">
                <div className="concept-preview__meta">
                  <strong>Ruta 42 · Centro</strong>
                  <span>Ejemplo</span>
                </div>
                <div className="concept-preview__eta">
                  <strong>En 4 min</strong>
                  <span>Parque Cuscatlán</span>
                </div>
                <svg viewBox="0 0 300 46" aria-hidden="true">
                  <path d="M9 35H117Q125 35 132 28L140 20Q147 13 155 13H290" fill="none" stroke="white" strokeWidth="4" />
                  <g fill={theme.primary} stroke="white" strokeWidth="4">
                    <circle cx="9" cy="35" r="6" /><circle cx="62" cy="35" r="6" />
                    <circle cx="218" cy="13" r="6" />
                  </g>
                  <circle cx="290" cy="13" r="9" fill={theme.accent} stroke="white" strokeWidth="2" />
                  <g transform="translate(96 3)">
                    <rect width="29" height="32" rx="6" fill="white" />
                    <rect x="4" y="6" width="21" height="13" rx="2" fill={theme.text} />
                    <circle cx="7" cy="25" r="2.5" fill={theme.primary} />
                    <circle cx="22" cy="25" r="2.5" fill={theme.primary} />
                  </g>
                </svg>
              </div>

              <div className="stack">
                <button
                  type="button"
                  className="btn btn--role-passenger"
                  onClick={() => showPassengerTab('inicio')}
                >
                  Soy pasajero <span aria-hidden="true">→</span>
                </button>
                <button
                  type="button"
                  className="btn btn--role-driver"
                  onClick={() => goTo({ mode: 'driver', tab: 'inicio' })}
                >
                  Soy motorista <span aria-hidden="true">→</span>
                </button>
              </div>

              <div className="concept-steps">
                <h3 className="concept-steps__title">Cómo funciona</h3>
                <ol>
                  <li>
                    <span className="concept-steps__num">1</span>
                    <div>
                      <strong>Decí a dónde vas</strong>
                      <p>Buscá un lugar o una parada en el mapa.</p>
                    </div>
                  </li>
                  <li>
                    <span className="concept-steps__num">2</span>
                    <div>
                      <strong>Te mostramos tu parada</strong>
                      <p>Usá tu ubicación o elegí una parada de la lista.</p>
                    </div>
                  </li>
                  <li>
                    <span className="concept-steps__num">3</span>
                    <div>
                      <strong>Mirá cuánto falta</strong>
                      <p>La llegada se actualiza en vivo con la ubicación del micro.</p>
                    </div>
                  </li>
                </ol>
              </div>

              <p className="home-note">
                Pasajero entra como invitado y tu ubicación no se guarda. Motorista inicia
                sesión para compartir la posición del micro.
              </p>
              <LegalLinks />
            </section>
          )}

          {mode !== 'home' && (
            <ConnectionNotice loading={loading} error={error} realtimeState={realtimeState} onRetry={reload} dark={isDriverMode} />
          )}

          {mode !== 'home' && !loading && !error && !route && (
            <section className={`card ${isDriverMode ? 'card--dark' : ''}`}>
              <p className="muted">No hay rutas disponibles en este momento.</p>
            </section>
          )}

          {mode === 'passenger' && !loading && !error && route && passengerTab === 'inicio' && (
            <HomeSummaryView
              route={route}
              stops={stops}
              vehicle={vehicle}
              vehicleStatus={realtimeState === 'subscribed' ? vehicleStatus : null}
              nowMs={nowMs}
              favoritas={favoritas}
              onOpenFavorite={handleOpenFavorite}
              onGoToMap={() => showPassengerTab('mapa')}
            />
          )}

          {mode === 'passenger' && !loading && !error && route && passengerTab === 'mapa' && (
            <PassengerView
              route={route}
              stops={stops}
              destinations={destinations}
              vehicle={vehicle}
              vehicleStatus={realtimeState === 'subscribed' ? vehicleStatus : null}
              realtimeState={realtimeState}
              nowMs={nowMs}
              selectedStopId={selectedStopId}
              onSelectStop={handleSelectStop}
              onResetStop={handleResetStop}
              isFav={isFav}
              onToggleFav={handleToggleFav}
              selectedPlace={selectedPlace}
              onSelectPlace={handleSelectPlace}
            />
          )}

          {mode === 'passenger' && !loading && !error && route && passengerTab === 'perfil' && (
            <ProfileView
              favoritesCount={favoritas.length}
              onClearFavorites={clear}
            />
          )}

          {mode === 'driver' && !loading && !error && route && (
            <Suspense
              fallback={
                <section className="card card--dark" aria-live="polite">
                  <p className="muted-dark">Cargando panel del motorista...</p>
                </section>
              }
            >
              <DriverView
                routes={routes}
                route={route}
                vehicles={vehicles}
                vehicle={vehicle}
                vehicleStatus={vehicleStatus}
                onStatusSaved={applyLocalStatus}
                onBack={() => goTo(HOME_SCREEN)}
              />
            </Suspense>
          )}
        </main>
      </div>

      {mode === 'passenger' && (
        <nav className="bottom-nav" aria-label="Navegación del pasajero">
          <div className="bottom-nav-inner">
            <button
              type="button"
              className={`bottom-nav-btn ${
                passengerTab === 'inicio' ? 'bottom-nav-btn--active' : ''
              }`}
              aria-current={passengerTab === 'inicio' ? 'page' : undefined}
              onClick={() => showPassengerTab('inicio')}
            >
              Inicio
            </button>
            <button
              type="button"
              className={`bottom-nav-btn ${
                passengerTab === 'mapa' ? 'bottom-nav-btn--active' : ''
              }`}
              aria-current={passengerTab === 'mapa' ? 'page' : undefined}
              onClick={() => showPassengerTab('mapa')}
            >
              Mapa
            </button>
            <button
              type="button"
              className={`bottom-nav-btn ${
                passengerTab === 'perfil' ? 'bottom-nav-btn--active' : ''
              }`}
              aria-current={passengerTab === 'perfil' ? 'page' : undefined}
              onClick={() => showPassengerTab('perfil')}
            >
              Perfil
            </button>
          </div>
        </nav>
      )}
    </div>
  )
}

export default App
