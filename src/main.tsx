import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import { App } from './App'
import { isAdminUrl } from './lib/adminRoutes'

// El panel admin va en su propio archivo: pasajeros y motoristas no lo descargan.
const AdminView = lazy(() => import('./components/admin/AdminView'))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {isAdminUrl(window.location.search) ? (
      <Suspense fallback={<p className="muted">Cargando panel...</p>}>
        <AdminView />
      </Suspense>
    ) : (
      <App />
    )}
  </StrictMode>
)
