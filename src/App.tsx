import { useState } from 'react'
import { DriverView } from './components/DriverView'
import { PassengerView } from './components/PassengerView'
import { useTransitData } from './hooks/useTransitData'

type AppMode = 'passenger' | 'driver'

export function App() {
  const [mode, setMode] = useState<AppMode>('passenger')
  const {
    loading,
    error,
    realtimeState,
    route,
    stops,
    destinations,
    vehicle,
    vehicleStatus,
    nowMs,
    reload,
    applyLocalStatus,
  } = useTransitData()

  return (
    <div className="app-shell">
      <header className="app-header">
        <div>
          <h1>¿Cuánto Falta?</h1>
          <p className="subtitle">San Salvador · Micro en vivo</p>
        </div>

        <nav className="mode-tabs" aria-label="Modo de uso">
          <button
            type="button"
            className={`tab-btn ${mode === 'passenger' ? 'tab-btn--active' : ''}`}
            aria-pressed={mode === 'passenger'}
            onClick={() => setMode('passenger')}
          >
            Pasajero
          </button>
          <button
            type="button"
            className={`tab-btn ${mode === 'driver' ? 'tab-btn--active' : ''}`}
            aria-pressed={mode === 'driver'}
            onClick={() => setMode('driver')}
          >
            Soy motorista
          </button>
        </nav>
      </header>

      <main className="app-main">
        {loading && (
          <section className="card" aria-live="polite">
            <p className="muted">Cargando ruta y paradas desde Supabase...</p>
          </section>
        )}

        {!loading && error && (
          <section className="card stack" role="alert">
            <p className="alert alert--error">
              No se pudo cargar la información: {error}
            </p>
            <button type="button" className="btn btn--primary" onClick={reload}>
              Reintentar
            </button>
          </section>
        )}

        {!loading && !error && !route && (
          <section className="card">
            <p className="muted">No hay rutas disponibles en este momento.</p>
          </section>
        )}

        {!loading && !error && route && mode === 'passenger' && (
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

        {!loading && !error && route && mode === 'driver' && (
          <DriverView
            route={route}
            vehicle={vehicle}
            vehicleStatus={vehicleStatus}
            onStatusSaved={applyLocalStatus}
          />
        )}
      </main>
    </div>
  )
}

export default App
