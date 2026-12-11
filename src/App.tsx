import { useCallback, useState } from 'react'
import busDarkIcon from './assets/bus-dark.svg'
import busLightIcon from './assets/bus-light.svg'
import { DriverView } from './components/DriverView'
import { HomeSummaryView } from './components/HomeSummaryView'
import { PassengerView } from './components/PassengerView'
import { ProfileView } from './components/ProfileView'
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
              onClick={() => setMode('home')}
            >
              ‹ Roles
            </button>
          )}
        </header>

        <main className="app-main">
          {mode === 'home' && (
            <section className="home-screen">
              <div className="home-copy">
                <h2>¿Cuánto Falta?</h2>
                <p className="muted">¿Cómo vas a usar la app hoy?</p>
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
                Pasajero entra como invitado. Motorista inicia sesión; elegir un rol no da permisos.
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
            <DriverView
              routes={routes}
              route={route}
              vehicle={vehicle}
              vehicleStatus={vehicleStatus}
              onStatusSaved={applyLocalStatus}
            />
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
