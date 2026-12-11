import { useState } from 'react'
import busDarkIcon from './assets/bus-dark.svg'
import busLightIcon from './assets/bus-light.svg'
import { DriverView } from './components/DriverView'
import { PassengerView } from './components/PassengerView'
import { useTransitData } from './hooks/useTransitData'

type AppMode = 'home' | 'passenger' | 'driver'

export function App() {
  const [mode, setMode] = useState<AppMode>('home')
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

  const isDriverMode = mode === 'driver'

  return (
    <div className={`app-viewport ${isDriverMode ? 'app-viewport--dark' : ''}`}>
      <div className="app-shell">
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
              ‹ Inicio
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
                  onClick={() => setMode('passenger')}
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

          {mode === 'passenger' && !loading && !error && route && (
            <PassengerView
              route={route}
              stops={stops}
              destinations={destinations}
              vehicle={vehicle}
              vehicleStatus={vehicleStatus}
              realtimeState={realtimeState}
              nowMs={nowMs}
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
    </div>
  )
}

export default App
