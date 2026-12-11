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
              onBack={() => setMode('home')}
            />
          )}
        </main>
      </div>
    </div>
  )
}

export default App
