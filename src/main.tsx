import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import { App } from './App'
import { isFleetPath } from './lib/fleetRoute'

// El panel de flota va en su propio archivo: pasajeros y motoristas no lo descargan.
const FleetApp = lazy(() => import('./components/fleet/FleetApp'))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {isFleetPath(window.location.pathname) ? (
      <Suspense fallback={<p className="muted" role="status">Cargando panel de flota...</p>}>
        <FleetApp />
      </Suspense>
    ) : (
      <App />
    )}
  </StrictMode>
)
