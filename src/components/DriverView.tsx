import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { interpolatePointAtFraction } from '../lib/transit'
import { shouldPersist, type LivePosition, type PersistState } from '../lib/liveLocation'
import { publishLivePosition } from '../lib/liveApi'
import {
  createTrailRecorder,
  makeTrailPoint,
  TRAIL_FLUSH_MS,
  type TrailRecorder,
  type TrailStats,
} from '../lib/trail'
import { sendTrailPoints } from '../lib/trailApi'
import { useLocationConsent } from '../hooks/useLocationConsent'
import { DeleteAccount } from './DeleteAccount'
import { LegalLinks } from './LegalLinks'
import { LocationNotice } from './LocationNotice'
import type {
  DriverRow,
  LocationSource,
  RouteRow,
  VehicleRow,
  VehicleStatusRow,
  VehicleStatusUpdateInput,
} from '../types/transit'

interface DriverViewProps {
  routes: RouteRow[]
  route: RouteRow | null
  vehicles?: VehicleRow[]
  vehicle: VehicleRow | null
  vehicleStatus: VehicleStatusRow | null
  onStatusSaved: (next: VehicleStatusRow) => void
  onBack?: () => void
}

/** Resuelve la ruta inicial preseleccionada según la unidad asignada al motorista. */
export function resolveDriverInitialRouteId(
  driver: DriverRow | null,
  vehicles: VehicleRow[],
  routes: RouteRow[],
  fallbackRouteId?: number
): number {
  const assignedVehicle = driver
    ? vehicles.find((v) => v.id === driver.vehicle_id)
    : vehicles[0]
  const candidateId = assignedVehicle?.route_id ?? fallbackRouteId
  if (candidateId != null && routes.some((r) => r.id === candidateId)) {
    return candidateId
  }
  return routes[0]?.id ?? candidateId ?? 1
}

export function friendlyLoginError(message: string): string {
  if (/invalid login credentials/i.test(message)) return 'Credenciales incorrectas. Revisá tu correo y contraseña.'
  if (/email not confirmed/i.test(message)) return 'Tu correo todavía no está confirmado.'
  if (/fetch|network/i.test(message)) return 'Sin conexión. Probá de nuevo.'
  // No mostramos el texto crudo del servidor: puede revelar detalles internos.
  return 'No se pudo iniciar sesión. Probá de nuevo.'
}

export function friendlyTxError(message: string): string {
  if (/fetch|network/i.test(message)) return 'Sin conexión. No se envió la ubicación; probá de nuevo.'
  return 'No se pudo enviar la ubicación. Probá de nuevo.'
}

/** Mensaje para el motorista según el error de GPS. Nunca el texto crudo del navegador. */
export function friendlyGpsError(code: number): { message: string; stop: boolean } {
  if (code === 1) {
    return {
      message: 'Sin permiso de ubicación. Activalo para esta página en tu navegador y volvé a tocar Compartir ubicación.',
      stop: true,
    }
  }
  // 2 = sin señal, 3 = tardó mucho: el GPS sigue intentando solo, no se apaga.
  return { message: 'Buscando señal de GPS... Seguí con la app abierta y la pantalla encendida.', stop: false }
}

interface WakeLockHandle {
  release(): Promise<void>
}

const SIM_STEP_FRACTION = 0.05
const SIM_INTERVAL_MS = 2500
const GPS_THROTTLE_MS = 3000

export function DriverView({
  routes,
  route,
  vehicles = [],
  vehicle,
  vehicleStatus,
  onStatusSaved,
  onBack,
}: DriverViewProps) {
  const [session, setSession] = useState<Session | null>(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [driver, setDriver] = useState<DriverRow | null>(null)
  const [profileAttempt, setProfileAttempt] = useState(0)
  const [driverLoadedFor, setDriverLoadedFor] = useState<Session | null>(null)
  const [driverError, setDriverError] = useState<string | null>(null)

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loginBusy, setLoginBusy] = useState(false)
  const [loginError, setLoginError] = useState<string | null>(null)

  const [deleteOpen, setDeleteOpen] = useState(false)
  const [accountDeleted, setAccountDeleted] = useState(false)
  const consent = useLocationConsent(driver?.user_id ?? null)
  const [noticeOpen, setNoticeOpen] = useState(false)
  const [consentNote, setConsentNote] = useState<string | null>(null)

  const allVehicles = useMemo(
    () => (vehicles.length > 0 ? vehicles : vehicle ? [vehicle] : []),
    [vehicles, vehicle]
  )
  const assignedVehicle = useMemo(
    () =>
      (driver ? allVehicles.find((v) => v.id === driver.vehicle_id) : undefined) ??
      vehicle,
    [driver, allVehicles, vehicle]
  )

  const [selectedRouteId, setSelectedRouteId] = useState<number>(() =>
    resolveDriverInitialRouteId(null, allVehicles, routes, route?.id)
  )
  const [routeConfirmed, setRouteConfirmed] = useState(false)
  const manualRouteRef = useRef(false)

  useEffect(() => {
    if (!manualRouteRef.current) {
      setSelectedRouteId(
        resolveDriverInitialRouteId(driver, allVehicles, routes, route?.id)
      )
    }
  }, [driver, allVehicles, routes, route?.id])

  const [txBusy, setTxBusy] = useState(false)
  const [txError, setTxError] = useState<string | null>(null)
  const [gpsActive, setGpsActive] = useState(false)
  const [simActive, setSimActive] = useState(false)
  const [simFraction, setSimFraction] = useState(0)

  const watchIdRef = useRef<number | null>(null)
  const simTimerRef = useRef<number | null>(null)
  const lastGpsSentMsRef = useRef(0)
  const simFractionRef = useRef(0)

  // Trayecto GPS (vehicle_trail). La cola vive mientras dure la sesión, así lo que no se
  // pudo subir sigue intentando aunque se toque Detener.
  const trailRef = useRef<TrailRecorder | null>(null)
  const trailTimerRef = useRef<number | null>(null)
  const [trailStats, setTrailStats] = useState<TrailStats | null>(null)

  // Pantalla encendida mientras se comparte con GPS (si el navegador lo permite).
  const wakeLockRef = useRef<WakeLockHandle | null>(null)
  const gpsActiveRef = useRef(false)
  const [screenLock, setScreenLock] = useState<'on' | 'unsupported' | null>(null)

  const selectedRoute = useMemo(
    () => routes.find((r) => r.id === selectedRouteId) ?? route,
    [routes, selectedRouteId, route]
  )

  const requestWakeLock = useCallback(async () => {
    const wakeLock = (navigator as Navigator & {
      wakeLock?: { request(type: 'screen'): Promise<WakeLockHandle> }
    }).wakeLock
    if (!wakeLock) {
      setScreenLock('unsupported')
      return
    }
    try {
      const lock = await wakeLock.request('screen')
      if (!gpsActiveRef.current) {
        void lock.release().catch(() => {})
        return
      }
      wakeLockRef.current = lock
      setScreenLock('on')
    } catch {
      setScreenLock('unsupported')
    }
  }, [])

  const releaseWakeLock = useCallback(() => {
    const lock = wakeLockRef.current
    wakeLockRef.current = null
    if (lock) void lock.release().catch(() => {})
    setScreenLock(null)
  }, [])

  const flushTrail = useCallback(() => {
    void trailRef.current?.flush()
  }, [])

  const getTrailRecorder = useCallback((): TrailRecorder => {
    if (!trailRef.current) {
      trailRef.current = createTrailRecorder(sendTrailPoints, setTrailStats)
      setTrailStats(trailRef.current.stats())
    }
    if (trailTimerRef.current === null) {
      trailTimerRef.current = window.setInterval(flushTrail, TRAIL_FLUSH_MS)
    }
    return trailRef.current
  }, [flushTrail])

  const resetTrail = useCallback(() => {
    if (trailTimerRef.current !== null) {
      window.clearInterval(trailTimerRef.current)
      trailTimerRef.current = null
    }
    trailRef.current = null
    setTrailStats(null)
  }, [])

  const clearTransmitters = useCallback(() => {
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current)
      watchIdRef.current = null
    }
    if (simTimerRef.current !== null) {
      window.clearInterval(simTimerRef.current)
      simTimerRef.current = null
    }
    gpsActiveRef.current = false
    releaseWakeLock()
    flushTrail()
    setGpsActive(false)
    setSimActive(false)
  }, [releaseWakeLock, flushTrail])

  // Al volver a la app: recuperar la pantalla encendida (el navegador la suelta al salir)
  // y subir lo pendiente. Al salir o al volver la red: intentar subir lo pendiente.
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && gpsActiveRef.current && !wakeLockRef.current) {
        void requestWakeLock()
      }
      flushTrail()
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('online', flushTrail)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('online', flushTrail)
    }
  }, [requestWakeLock, flushTrail])

  useEffect(() => () => {
    if (trailTimerRef.current !== null) window.clearInterval(trailTimerRef.current)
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
        resetTrail()
        setDriver(null)
        setRouteConfirmed(false)
        setNoticeOpen(false)
        setConsentNote(null)
        setDeleteOpen(false)
        manualRouteRef.current = false
      }
    })

    return () => {
      mounted = false
      sub.subscription.unsubscribe()
      clearTransmitters()
    }
  }, [clearTransmitters, resetTrail])

  useEffect(() => {
    if (!session) {
      setDriver(null)
      setDriverError(null)
      setDriverLoadedFor(null)
      return
    }

    let cancelled = false
    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 15000)
    async function loadDriverProfile() {
      setDriverError(null)
      try {
        const { data, error } = await supabase
          .from('drivers')
          .select('user_id, display_name, vehicle_id')
          .abortSignal(controller.signal)
          .maybeSingle()
        if (cancelled) return
        setDriverLoadedFor(session)
        setDriverError(error ? 'No pudimos cargar tu unidad. Probá de nuevo.' : null)
        setDriver(error ? null : (data as DriverRow | null))
      } catch {
        if (cancelled) return
        setDriver(null)
        setDriverError('No pudimos cargar tu unidad. Probá de nuevo.')
        setDriverLoadedFor(session)
      } finally {
        window.clearTimeout(timeout)
      }
    }

    void loadDriverProfile()
    return () => {
      cancelled = true
      window.clearTimeout(timeout)
      controller.abort()
    }
  }, [session, profileAttempt])

  const persistRef = useRef<PersistState | null>(null)
  // Última posición conocida: la parada (is_active=false) la repite para que el pasajero no pierda el punto.
  const lastStatusRef = useRef<VehicleStatusRow | null>(vehicleStatus)
  useEffect(() => {
    if (vehicleStatus && (!driver || vehicleStatus.vehicle_id === driver.vehicle_id)) {
      lastStatusRef.current = vehicleStatus
    }
  }, [vehicleStatus, driver])
  useEffect(() => {
    persistRef.current = null
  }, [driver?.vehicle_id])

  // Manda la posición en vivo (Broadcast) y, cada PERSIST_INTERVAL_MS o al arrancar/detener,
  // también la guarda en vehicle_status. El pasajero escucha el canal, no la tabla.
  const sendUpdate = useCallback(
    async (patch: VehicleStatusUpdateInput): Promise<boolean> => {
      if (!driver) return false
      const vehicleId = driver.vehicle_id
      const last = lastStatusRef.current?.vehicle_id === vehicleId ? lastStatusRef.current : null
      const position: LivePosition = {
        vehicle_id: vehicleId,
        lat: patch.lat !== undefined ? patch.lat : last?.lat ?? null,
        lng: patch.lng !== undefined ? patch.lng : last?.lng ?? null,
        source: patch.source ?? last?.source ?? 'gps',
        is_active: patch.is_active,
      }
      const nowMs = Date.now()
      const persist = shouldPersist(persistRef.current, patch.is_active, nowMs)

      setTxBusy(true)
      setTxError(null)

      const [liveOk, saved] = await Promise.all([
        publishLivePosition(position),
        persist
          ? supabase
              .from('vehicle_status')
              .update(patch)
              .eq('vehicle_id', vehicleId)
              .select('vehicle_id, lat, lng, source, is_active, updated_at')
              .single()
              .then(
                (res) => res,
                () => ({ data: null, error: { message: 'network' } })
              )
          : Promise.resolve(null),
      ])

      setTxBusy(false)

      const savedOk = saved !== null && !saved.error && saved.data !== null
      if (savedOk) persistRef.current = { atMs: nowMs, isActive: patch.is_active }

      if (!liveOk && !savedOk) {
        setTxError('No se pudo enviar la ubicación. Revisá tu conexión y probá de nuevo.')
        return false
      }
      if (!liveOk) {
        setTxError('Se guardó la ubicación, pero no llegó en vivo a los pasajeros. Probá de nuevo.')
      } else if (persist && !savedOk) {
        setTxError('La ubicación llegó en vivo, pero no se pudo guardar. Se reintenta sola.')
      }

      const next: VehicleStatusRow = savedOk
        ? (saved.data as VehicleStatusRow)
        : { ...position, updated_at: new Date(nowMs).toISOString() }
      lastStatusRef.current = next
      onStatusSaved(next)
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
      setLoginError(friendlyLoginError(error.message))
      return
    }
    setPassword('')
    setAccountDeleted(false)
  }

  const handleSignOut = async () => {
    clearTransmitters()
    setRouteConfirmed(false)
    manualRouteRef.current = false
    // Subir lo pendiente del trayecto antes de perder la sesión.
    await trailRef.current?.flush()
    resetTrail()
    await supabase.auth.signOut()
  }

  const pushSimStep = useCallback(
    async (nextFraction: number) => {
      const targetRoute = selectedRoute
      if (!targetRoute || targetRoute.path.length === 0) {
        setTxError('No hay trazado cargado para simular.')
        return
      }
      const wrapped = nextFraction > 1 ? 0 : nextFraction
      simFractionRef.current = wrapped
      setSimFraction(wrapped)
      const point = interpolatePointAtFraction(targetRoute.path, wrapped)
      await sendUpdate({
        lat: Number(point.lat.toFixed(6)),
        lng: Number(point.lng.toFixed(6)),
        source: 'sim',
        is_active: true,
      })
    },
    [selectedRoute, sendUpdate]
  )

  const handleStartSim = () => {
    if (!routeConfirmed) return
    clearTransmitters()
    setSimActive(true)
    void pushSimStep(simFractionRef.current)

    simTimerRef.current = window.setInterval(() => {
      const next = simFractionRef.current + SIM_STEP_FRACTION
      void pushSimStep(next > 1 ? 0 : next)
    }, SIM_INTERVAL_MS)
  }

  const handleStartGps = () => {
    if (!routeConfirmed) return
    if (!('geolocation' in navigator)) {
      setTxError('Este navegador no soporta geolocalización.')
      return
    }

    clearTransmitters()
    setGpsActive(true)
    gpsActiveRef.current = true
    lastGpsSentMsRef.current = 0
    void requestWakeLock()
    const trail = driver ? getTrailRecorder() : null
    const vehicleId = driver?.vehicle_id

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const now = Date.now()
        if (now - lastGpsSentMsRef.current < GPS_THROTTLE_MS) return
        lastGpsSentMsRef.current = now

        if (trail && vehicleId !== undefined) {
          const point = makeTrailPoint(vehicleId, pos.coords, pos.timestamp || now)
          if (point) trail.add(point)
        }

        void sendUpdate({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          source: 'gps',
          is_active: true,
        })
      },
      (geoErr) => {
        const { message, stop } = friendlyGpsError(geoErr.code)
        setTxError(message)
        if (stop) clearTransmitters()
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

  const handleShare = () => {
    setConsentNote(null)
    if (consent.status === 'accepted') handleStartGps()
    else setNoticeOpen(true)
  }

  const handleAcceptNotice = async (): Promise<boolean> => {
    const saved = await consent.accept()
    if (saved) {
      setNoticeOpen(false)
      handleStartGps()
    }
    return saved
  }

  const stopIfSharing = async () => {
    if (gpsActive || simActive) await handleStop()
  }

  const handleWithdrawConsent = async () => {
    await stopIfSharing()
    const removed = await consent.withdraw()
    setConsentNote(
      removed
        ? 'Permiso retirado. Para volver a compartir te lo pedimos de nuevo.'
        : 'Dejaste de compartir, pero no pudimos retirar el permiso. Probá de nuevo.'
    )
  }

  const handleOpenDelete = () => {
    void stopIfSharing()
    setDeleteOpen(true)
  }

  const handleDeleted = () => {
    resetTrail()
    setDeleteOpen(false)
    setAccountDeleted(true)
  }

  const isSimulatedActive =
    Boolean(vehicleStatus?.is_active) && vehicleStatus?.source === 'sim'

  if (authLoading) {
    return (
      <section className="card card--dark" aria-live="polite">
        <p className="muted-dark">Verificando sesión de motorista...</p>
      </section>
    )
  }

  if (!session) {
    return (
      <section className="stack login">
        <div className="eyebrow-block">
          <span className="eyebrow eyebrow--dark">04 / MODO CONDUCTOR</span>
          <h2 className="page-title page-title--dark">Motorista</h2>
          <p className="muted-dark">Ingresá para compartir la ubicación de tu unidad.</p>
        </div>

        {accountDeleted && (
          <p className="alert alert--ok" role="status">
            Tu cuenta y tus recorridos se eliminaron.
          </p>
        )}

        <form className="login__form" onSubmit={handleLogin}>
          <label className="field field--dark">
            <span>Correo</span>
            <input
              type="email"
              required
              autoComplete="email"
              placeholder="motorista@ejemplo.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>

          <label className="field field--dark">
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
            <p className="login__error" role="alert">
              {loginError}
            </p>
          )}

          <div className="login__actions">
            <button type="submit" className="btn btn--mint" disabled={loginBusy}>
              {loginBusy ? 'Ingresando...' : 'Entrar'}
            </button>
            {onBack && (
              <button type="button" className="btn btn--dark-outline" onClick={onBack}>
                Volver
              </button>
            )}
          </div>
        </form>

        <p className="muted-dark small">
          Solo motoristas con una unidad asignada pueden compartir ubicación. Los pasajeros no
          necesitan cuenta.
        </p>
        <LegalLinks dark />
      </section>
    )
  }

  // Va antes de cargar la unidad: confirmar la contraseña renueva la sesión y la recarga.
  if (deleteOpen) {
    return (
      <DeleteAccount
        email={session.user.email ?? ''}
        onDeleted={handleDeleted}
        onCancel={() => setDeleteOpen(false)}
      />
    )
  }

  if (driverLoadedFor !== session) {
    return (
      <section className="card card--dark" role="status" aria-live="polite" aria-busy="true">
        <p className="muted-dark">Cargando tu unidad...</p>
      </section>
    )
  }

  if (driverError || !driver) {
    return (
      <section className="card card--dark stack">
        <h2 className="title-dark">{driverError ? 'No pudimos cargar tu unidad' : 'Cuenta sin unidad asignada'}</h2>
        <p className="alert alert--error" role="alert">
          {driverError ??
            'Todavía no tenés una unidad asignada. Pedile ayuda a tu administrador.'}
        </p>
        {driverError && (
          <button type="button" className="btn btn--mint" onClick={() => {
            setDriverLoadedFor(null)
            setProfileAttempt(attempt => attempt + 1)
          }}>Reintentar</button>
        )}
        <button type="button" className="btn btn--dark-outline" onClick={handleSignOut}>
          Cerrar sesión
        </button>
        {!driverError && (
          <button type="button" className="btn btn--dark-ghost" onClick={handleOpenDelete}>
            Eliminar mi cuenta
          </button>
        )}
      </section>
    )
  }

  return (
    <section className="stack">
      <div className="row-between">
        <div className="eyebrow-block">
          <span className="eyebrow eyebrow--dark">04 / MODO CONDUCTOR</span>
          <h2 className="page-title page-title--dark">Motorista</h2>
          <p className="muted-dark">Compartí la ubicación solo durante el viaje.</p>
        </div>
        {isSimulatedActive && (
          <span className="pill pill--sim">Datos simulados</span>
        )}
      </div>

      <div className="card card--dark stack">
        <div className="row-between">
          <div>
            <h3 className="title-dark">{driver.display_name}</h3>
            <p className="muted-dark">
              {assignedVehicle?.public_label ?? `Micro ${driver.vehicle_id}`} ·{' '}
              {selectedRoute?.name ?? '—'} · {selectedRoute?.direction ?? '—'}
            </p>
          </div>
          <button type="button" className="btn btn--dark-ghost" onClick={handleSignOut}>
            Salir
          </button>
        </div>

        <div className="chip-status">
          <span
            className={`status-dot ${
              vehicleStatus?.is_active ? 'status-dot--live' : 'status-dot--off'
            }`}
          />
          {vehicleStatus?.is_active
            ? `Enviando · última señal ${new Date(
                vehicleStatus.updated_at
              ).toLocaleTimeString('es-SV')}`
            : 'Detenido · sin transmisión activa'}
        </div>
      </div>

      <div className="card card--dark stack">
        <label className="field field--dark">
          <span>Elegí tu ruta</span>
          <select
            value={selectedRouteId}
            onChange={(e) => {
              manualRouteRef.current = true
              setSelectedRouteId(Number(e.target.value))
              setRouteConfirmed(false)
            }}
            disabled={routes.length === 0}
          >
            {routes.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name} · {r.direction}
              </option>
            ))}
          </select>
        </label>

        <div className="row-between">
          <button
            type="button"
            className="btn btn--mint"
            onClick={() => setRouteConfirmed(true)}
            disabled={routes.length === 0 || routeConfirmed}
          >
            {routeConfirmed ? 'Ruta confirmada' : 'Confirmar ruta'}
          </button>
          <span className="muted-dark small">
            {routeConfirmed
              ? 'Listo para compartir ubicación'
              : 'Confirmá la ruta para habilitar GPS/simulador'}
          </span>
        </div>
        <p className="muted-dark small">
          Solo lectura desde routes · esta selección no se escribe en Supabase.
        </p>
      </div>

      {noticeOpen ? (
        <LocationNotice onAccept={handleAcceptNotice} onCancel={() => setNoticeOpen(false)} />
      ) : (
        <button
          type="button"
          className={`btn ${gpsActive ? 'btn--mint' : 'btn--dark-primary'}`}
          onClick={handleShare}
          disabled={!routeConfirmed || consent.status === 'checking' || (txBusy && !gpsActive)}
        >
          {gpsActive ? 'Compartiendo ubicación (GPS)...' : 'Compartir ubicación'}
        </button>
      )}

      {(gpsActive || trailStats) && (
        <div className="card card--dark stack" aria-live="polite">
          <p className="muted-dark small" data-testid="trail-status">
            {trailStats
              ? `Trayecto: ${trailStats.sent} puntos guardados` +
                (trailStats.pending > 0 ? ` · ${trailStats.pending} por subir` : '')
              : 'Trayecto: esperando la primera posición'}
          </p>
          {gpsActive && (
            <p className="muted-dark small">
              {screenLock === 'on'
                ? 'La pantalla se queda encendida mientras compartís.'
                : 'Dejá la app abierta y la pantalla encendida mientras compartís.'}
            </p>
          )}
        </div>
      )}

      <button
        type="button"
        className="btn btn--dark-outline"
        onClick={handleStop}
        disabled={txBusy}
      >
        Detener
      </button>

      <div className="card card--dark stack">
        <div className="row-between">
          <h3 className="title-dark">Simulador de recorrido</h3>
          {isSimulatedActive && (
            <span className="pill pill--sim">Datos simulados</span>
          )}
        </div>
        <p className="muted-dark small">
          {simActive
            ? `Simulación automática activa (${Math.round(simFraction * 100)}%)`
            : `Avance manual sobre ${selectedRoute?.name ?? 'la ruta'} (${Math.round(
                simFraction * 100
              )}%).`}
        </p>

        <div className="driver-actions">
          <button
            type="button"
            className="btn btn--dark-secondary"
            onClick={() =>
              void pushSimStep(
                simFractionRef.current + SIM_STEP_FRACTION > 1
                  ? 0
                  : simFractionRef.current + SIM_STEP_FRACTION
              )
            }
            disabled={!routeConfirmed || txBusy || !selectedRoute}
          >
            Avanzar
          </button>

          <button
            type="button"
            className={`btn ${simActive ? 'btn--mint' : 'btn--dark-secondary'}`}
            onClick={simActive ? clearTransmitters : handleStartSim}
            disabled={!routeConfirmed}
          >
            {simActive ? 'Pausar' : 'Auto'}
          </button>
        </div>

        {txError && (
          <p className="alert alert--error" role="alert">
            Error al actualizar estado: {txError}
          </p>
        )}
      </div>

      <div className="card card--dark stack">
        <h3 className="title-dark">Tu cuenta y tus datos</h3>
        {consentNote && (
          <p className="muted-dark small" role="status">
            {consentNote}
          </p>
        )}
        {consent.status === 'accepted' && (
          <button
            type="button"
            className="btn btn--dark-outline"
            onClick={() => void handleWithdrawConsent()}
          >
            Retirar permiso de ubicación
          </button>
        )}
        <button type="button" className="btn btn--dark-ghost" onClick={handleOpenDelete}>
          Eliminar mi cuenta
        </button>
        <LegalLinks dark />
      </div>
    </section>
  )
}

export default DriverView
