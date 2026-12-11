import { Suspense, lazy, useCallback, useState } from 'react'
import busDarkIcon from './assets/bus-dark.svg'
import busLightIcon from './assets/bus-light.svg'
import { HomeSummaryView } from './components/HomeSummaryView'
import { PassengerView } from './components/PassengerView'
import { ProfileView } from './components/ProfileView'

const DriverView = lazy(() => import('./components/DriverView'))
import { useFavoritas } from './hooks/useFavoritas'
import { useTransitData } from './hooks/useTransitData'
import type { StopRow } from './types/transit'

type AppMode = 'home' | 'passenger' | 'driver'
type PassengerTab = 'inicio' | 'mapa' | 'perfil'

export function App() {
  const [mode, setMode] = useState<AppMode>('home')
  const [passengerTab, setPassengerTab] = useState<PassengerTab>('inicio')
  const [selectedStopId, setSelectedStopId] = useState<number | null>(null)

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

  const isDriverMode = mode === 'driver'

  const handleSelectStop = useCallback(
    (stop: StopRow) => {
      setSelectedStopId(stop.id)
      registrarUso(stop.id, stop.route_id)
    },
    [registrarUso]
  )

  const handleOpenFavorite = useCallback(
    (stop: StopRow) => {
      handleSelectStop(stop)
      setPassengerTab('mapa')
    },
    [handleSelectStop]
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

  return (
    <div className={`app-viewport ${isDriverMode ? 'app-viewport--dark' : ''}`}>
      <div className={`app-shell ${mode === 'passenger' ? 'app-shell--with-nav' : ''}`}>
        <header className="app-header">
          <div className="brand">
            <div className={`brand-badge ${isDriverMode ? 'brand-badge--dark' : ''}`}>
              <img
                src={isDriverMode ? busDarkIcon : busLightIcon}
                alt=""
                width={20}
                height={20}
              />
            </div>
            <div>
              <h1>¿Cuánto Falta?</h1>
              <p className="subtitle">SAN SALVADOR</p>
            </div>
          </div>

          {mode !== 'home' && (
            <button
              type="button"
              className={`back-link ${isDriverMode ? 'back-link--dark' : ''}`}
              aria-label="Volver a elegir rol"
              onClick={() => setMode('home')}
            >
              <span aria-hidden="true">‹</span> Roles
            </button>
          )}
        </header>

        <main className="app-main">
          {mode === 'home' && (
            <section className="home-screen">
              <div className="home-copy">
                <span className="eyebrow">MICROS EN TIEMPO REAL</span>
                <h2>Sabé cuánto falta para que pase tu micro.</h2>
                <p className="muted">
                  El motorista comparte su ubicación y vos ves en vivo cuándo llega a tu parada.
                  Sin esperar a ciegas.
                </p>
              </div>

              <div className="concept-preview" aria-hidden="true">
                <div className="concept-preview__meta">
                  <strong>Ruta 42</strong>
                  <span>Hacia Centro</span>
                  <strong className="concept-preview__stop">Parque Cuscatlán</strong>
                </div>
                <p className="concept-preview__eta">En 4 min</p>
                <div className="concept-preview__track">
                  <span className="concept-preview__bus" />
                  <span className="concept-preview__line" />
                  <span className="concept-preview__stop-dot" />
                </div>
                <p className="concept-preview__caption">Última señal hace 3 s</p>
              </div>

              <div className="concept-steps">
                <h3 className="concept-steps__title">Cómo funciona</h3>
                <ol>
                  <li>
                    <span className="concept-steps__num">1</span>
                    <div>
                      <strong>Decí a dónde vas</strong>
                      <p>Elegí tu destino y la ruta que te sirve.</p>
                    </div>
                  </li>
                  <li>
                    <span className="concept-steps__num">2</span>
                    <div>
                      <strong>Te mostramos tu parada</strong>
                      <p>Solo la más cercana por donde viene el micro, no todas.</p>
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

              <div className="stack">
                <button
                  type="button"
                  className="btn btn--role-passenger"
                  onClick={() => {
                    setPassengerTab('inicio')
                    setMode('passenger')
                  }}
                >
                  Soy pasajero
                </button>
                <button
                  type="button"
                  className="btn btn--role-driver"
                  onClick={() => setMode('driver')}
                >
                  Soy motorista
                </button>
              </div>

              <p className="home-note">
                Pasajero entra como invitado y tu ubicación no se guarda. Motorista inicia
                sesión para compartir la posición del micro.
              </p>
            </section>
          )}

          {mode !== 'home' && loading && (
            <section className={`card ${isDriverMode ? 'card--dark' : ''}`} aria-live="polite">
              <p className="muted">Cargando ruta y paradas desde Supabase...</p>
            </section>
          )}

          {mode !== 'home' && !loading && error && (
            <section className={`card stack ${isDriverMode ? 'card--dark' : ''}`} role="alert">
              <p className="alert alert--error">
                No se pudo cargar la información: {error}
              </p>
              <button type="button" className="btn btn--primary" onClick={reload}>
                Reintentar
              </button>
            </section>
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
              vehicleStatus={vehicleStatus}
              nowMs={nowMs}
              favoritas={favoritas}
              onOpenFavorite={handleOpenFavorite}
              onGoToMap={() => setPassengerTab('mapa')}
            />
          )}

          {mode === 'passenger' && !loading && !error && route && passengerTab === 'mapa' && (
            <PassengerView
              route={route}
              stops={stops}
              destinations={destinations}
              vehicle={vehicle}
              vehicleStatus={vehicleStatus}
              realtimeState={realtimeState}
              nowMs={nowMs}
              selectedStopId={selectedStopId}
              onSelectStop={handleSelectStop}
              isFav={isFav}
              onToggleFav={handleToggleFav}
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
                onBack={() => setMode('home')}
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
              onClick={() => setPassengerTab('inicio')}
            >
              Inicio
            </button>
            <button
              type="button"
              className={`bottom-nav-btn ${
                passengerTab === 'mapa' ? 'bottom-nav-btn--active' : ''
              }`}
              aria-current={passengerTab === 'mapa' ? 'page' : undefined}
              onClick={() => setPassengerTab('mapa')}
            >
              Mapa
            </button>
            <button
              type="button"
              className={`bottom-nav-btn ${
                passengerTab === 'perfil' ? 'bottom-nav-btn--active' : ''
              }`}
              aria-current={passengerTab === 'perfil' ? 'page' : undefined}
              onClick={() => setPassengerTab('perfil')}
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
