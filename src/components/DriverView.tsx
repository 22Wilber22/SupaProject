import { FormEvent, useCallback, useEffect, useRef, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { interpolatePointAtFraction } from '../lib/transit'
import type {
  DriverRow,
  LocationSource,
  RouteRow,
  VehicleRow,
  VehicleStatusRow,
  VehicleStatusUpdateInput,
} from '../types/transit'

interface DriverViewProps {
  route: RouteRow | null
  vehicle: VehicleRow | null
  vehicleStatus: VehicleStatusRow | null
  onStatusSaved: (next: VehicleStatusRow) => void
}

const SIM_STEP_FRACTION = 0.05
const SIM_INTERVAL_MS = 2500
const GPS_THROTTLE_MS = 3000

export function DriverView({
  route,
  vehicle,
  vehicleStatus,
  onStatusSaved,
}: DriverViewProps) {
  const [session, setSession] = useState<Session | null>(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [driver, setDriver] = useState<DriverRow | null>(null)
  const [driverError, setDriverError] = useState<string | null>(null)

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loginBusy, setLoginBusy] = useState(false)
  const [loginError, setLoginError] = useState<string | null>(null)

  const [txBusy, setTxBusy] = useState(false)
  const [txError, setTxError] = useState<string | null>(null)
  const [gpsActive, setGpsActive] = useState(false)
  const [simActive, setSimActive] = useState(false)
  const [simFraction, setSimFraction] = useState(0)

  const watchIdRef = useRef<number | null>(null)
  const simTimerRef = useRef<number | null>(null)
  const lastGpsSentMsRef = useRef(0)
  const simFractionRef = useRef(0)

  const clearTransmitters = useCallback(() => {
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current)
      watchIdRef.current = null
    }
    if (simTimerRef.current !== null) {
      window.clearInterval(simTimerRef.current)
      simTimerRef.current = null
    }
    setGpsActive(false)
    setSimActive(false)
  }, [])

  useEffect(() => {
    let mounted = true
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return
      setSession(data.session)
      setAuthLoading(false)
    })

    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession)
      if (!nextSession) {
        clearTransmitters()
        setDriver(null)
      }
    })

    return () => {
      mounted = false
      sub.subscription.unsubscribe()
      clearTransmitters()
    }
  }, [clearTransmitters])

  useEffect(() => {
    if (!session) {
      setDriver(null)
      setDriverError(null)
      return
    }

    let cancelled = false
    async function loadDriverProfile() {
      setDriverError(null)
      const { data, error } = await supabase
        .from('drivers')
        .select('user_id, display_name, vehicle_id')
        .maybeSingle()

      if (cancelled) return
      if (error) {
        setDriverError(error.message)
        setDriver(null)
        return
      }
      setDriver((data as DriverRow | null) ?? null)
    }

    void loadDriverProfile()
    return () => {
      cancelled = true
    }
  }, [session])

  const sendUpdate = useCallback(
    async (patch: VehicleStatusUpdateInput): Promise<boolean> => {
      if (!driver) return false
      setTxBusy(true)
      setTxError(null)

      const { data, error } = await supabase
        .from('vehicle_status')
        .update(patch)
        .eq('vehicle_id', driver.vehicle_id)
        .select('vehicle_id, lat, lng, source, is_active, updated_at')
        .single()

      setTxBusy(false)

      if (error) {
        setTxError(error.message)
        return false
      }

      onStatusSaved(data as VehicleStatusRow)
      return true
    },
    [driver, onStatusSaved]
  )

  const handleLogin = async (event: FormEvent) => {
    event.preventDefault()
    setLoginBusy(true)
    setLoginError(null)

    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    })

    setLoginBusy(false)
    if (error) {
      setLoginError(error.message)
      return
    }
    setPassword('')
  }

  const handleSignOut = async () => {
    clearTransmitters()
    await supabase.auth.signOut()
  }

  const pushSimStep = useCallback(
    async (nextFraction: number) => {
      if (!route || route.path.length === 0) {
        setTxError('No hay trazado cargado para simular.')
        return
      }
      const wrapped = nextFraction > 1 ? 0 : nextFraction
      simFractionRef.current = wrapped
      setSimFraction(wrapped)
      const point = interpolatePointAtFraction(route.path, wrapped)
      await sendUpdate({
        lat: Number(point.lat.toFixed(6)),
        lng: Number(point.lng.toFixed(6)),
        source: 'sim',
        is_active: true,
      })
    },
    [route, sendUpdate]
  )

  const handleStartSim = () => {
    clearTransmitters()
    setSimActive(true)
    void pushSimStep(simFractionRef.current)

    simTimerRef.current = window.setInterval(() => {
      const next = simFractionRef.current + SIM_STEP_FRACTION
      void pushSimStep(next > 1 ? 0 : next)
    }, SIM_INTERVAL_MS)
  }

  const handleStartGps = () => {
    if (!('geolocation' in navigator)) {
      setTxError('Este navegador no soporta geolocalización.')
      return
    }

    clearTransmitters()
    setGpsActive(true)
    lastGpsSentMsRef.current = 0

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const now = Date.now()
        if (now - lastGpsSentMsRef.current < GPS_THROTTLE_MS) return
        lastGpsSentMsRef.current = now

        void sendUpdate({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          source: 'gps',
          is_active: true,
        })
      },
      (geoErr) => {
        setTxError(`Error de GPS: ${geoErr.message}`)
        clearTransmitters()
      },
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 10000 }
    )
  }

  const handleStop = async () => {
    const activeSource: LocationSource = simActive
      ? 'sim'
      : vehicleStatus?.source ?? 'gps'
    clearTransmitters()
    await sendUpdate({ is_active: false, source: activeSource })
  }

  if (authLoading) {
    return (
      <section className="card" aria-live="polite">
        <p className="muted">Verificando sesión de motorista...</p>
      </section>
    )
  }

  if (!session) {
    return (
      <section className="card">
        <h2>Acceso de motorista</h2>
        <p className="muted">
          Iniciá sesión con tu cuenta autorizada para transmitir la ubicación de{' '}
          {vehicle?.public_label ?? 'tu unidad'}.
        </p>

        <form className="stack" onSubmit={handleLogin}>
          <label className="field">
            <span>Correo</span>
            <input
              type="email"
              required
              autoComplete="email"
              placeholder="motorista@demo.sv"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>

          <label className="field">
            <span>Contraseña</span>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>

          {loginError && (
            <p className="alert alert--error" role="alert">
              No se pudo iniciar sesión: {loginError}
            </p>
          )}

          <button type="submit" className="btn btn--primary" disabled={loginBusy}>
            {loginBusy ? 'Entrando...' : 'Entrar como motorista'}
          </button>
        </form>
      </section>
    )
  }

  if (driverError || !driver) {
    return (
      <section className="card stack">
        <h2>Cuenta sin unidad asignada</h2>
        <p className="alert alert--error" role="alert">
          {driverError ??
            'Tu usuario está autenticado pero no tiene una fila asignada en drivers.'}
        </p>
        <button type="button" className="btn btn--secondary" onClick={handleSignOut}>
          Cerrar sesión
        </button>
      </section>
    )
  }

  return (
    <section className="stack">
      <div className="card stack">
        <div className="row-between">
          <div>
            <h2>{driver.display_name}</h2>
            <p className="muted">
              Unidad asignada: <strong>{vehicle?.public_label ?? `Micro ${driver.vehicle_id}`}</strong>
            </p>
          </div>
          <button type="button" className="btn btn--ghost" onClick={handleSignOut}>
            Salir
          </button>
        </div>

        <div className="driver-actions">
          <button
            type="button"
            className={`btn ${gpsActive ? 'btn--active' : 'btn--primary'}`}
            onClick={handleStartGps}
            disabled={txBusy && !gpsActive}
          >
            {gpsActive ? 'GPS transmitiendo...' : 'Transmitir GPS'}
          </button>

          <button
            type="button"
            className={`btn ${simActive ? 'btn--active' : 'btn--secondary'}`}
            onClick={simActive ? clearTransmitters : handleStartSim}
          >
            {simActive ? 'Pausar simulador' : 'Iniciar simulador'}
          </button>

          <button
            type="button"
            className="btn btn--secondary"
            onClick={() =>
              void pushSimStep(
                simFractionRef.current + SIM_STEP_FRACTION > 1
                  ? 0
                  : simFractionRef.current + SIM_STEP_FRACTION
              )
            }
            disabled={txBusy || !route}
          >
            Avanzar un punto ({Math.round(simFraction * 100)}%)
          </button>

          <button
            type="button"
            className="btn btn--danger"
            onClick={handleStop}
            disabled={txBusy}
          >
            Detener servicio
          </button>
        </div>

        {txError && (
          <p className="alert alert--error" role="alert">
            Error al actualizar estado: {txError}
          </p>
        )}
      </div>

      <div className="card stack">
        <h3>Estado guardado en Supabase</h3>
        {vehicleStatus ? (
          <dl className="status-grid">
            <div>
              <dt>Activo</dt>
              <dd>{vehicleStatus.is_active ? 'Sí' : 'No'}</dd>
            </div>
            <div>
              <dt>Fuente</dt>
              <dd>{vehicleStatus.source === 'sim' ? 'Simulador' : 'GPS'}</dd>
            </div>
            <div>
              <dt>Coordenadas</dt>
              <dd>
                {vehicleStatus.lat != null && vehicleStatus.lng != null
                  ? `${vehicleStatus.lat.toFixed(5)}, ${vehicleStatus.lng.toFixed(5)}`
                  : 'Sin coordenadas'}
              </dd>
            </div>
            <div>
              <dt>Última señal (servidor)</dt>
              <dd>{new Date(vehicleStatus.updated_at).toLocaleTimeString('es-SV')}</dd>
            </div>
          </dl>
        ) : (
          <p className="muted">Sin datos de unidad.</p>
        )}
      </div>
    </section>
  )
}
