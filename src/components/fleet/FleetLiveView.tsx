import { useCallback, useMemo, useState } from 'react'
import {
  LOOPS_GOAL_PER_DAY,
  STATE_LABEL,
  formatClock,
  headingStop,
  liveHeadline,
  routeTerminals,
  unitTag,
  type FleetBusSituation,
  type FleetLoop,
  type FleetTerminalEvent,
} from '../../lib/fleet'
import type { RouteRow, StopRow } from '../../types/transit'
import { FleetMap, type FleetMapBus } from './FleetMap'

export interface FleetBusView extends FleetMapBus {
  situation: FleetBusSituation
  route: RouteRow | null
  loops: FleetLoop[]
  lastEvent: FleetTerminalEvent | undefined
}

interface FleetLiveViewProps {
  buses: FleetBusView[]
  routes: RouteRow[]
  stops: StopRow[]
  nowMs: number
}

const STATE_CLASS: Record<FleetBusView['state'], string> = {
  en_ruta: 'fleet-ok',
  en_terminal: 'fleet-ok',
  fuera_de_ruta: 'fleet-bad',
  sin_senal: 'fleet-late',
  apagado: 'fleet-off',
}

function ago(seconds: number): string {
  if (seconds < 60) return `hace ${seconds} s`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `hace ${minutes} min`
  return `hace ${Math.floor(minutes / 60)} h`
}

/** Dónde está o hacia dónde va, en palabras. */
export function describeWhere(bus: FleetBusView, stops: StopRow[]): string {
  const { situation } = bus
  if (bus.state === 'apagado') return 'No está transmitiendo'
  if (bus.state === 'fuera_de_ruta') {
    const km = (situation.distanceToRouteMeters ?? 0) / 1000
    const near = situation.nearStop ? ` · cerca de ${situation.nearStop.name}` : ''
    return `A ${km >= 1 ? `${km.toFixed(1)} km` : `${situation.distanceToRouteMeters} m`} del recorrido${near}`
  }
  if (bus.state === 'en_terminal') return `En ${situation.nearStop?.name ?? 'la terminal'}`
  const toward = bus.route ? headingStop(bus.lastEvent, routeTerminals(stops, bus.route.id)) : null
  const near = situation.nearStop ? `cerca de ${situation.nearStop.name}` : 'en el recorrido'
  return toward ? `Hacia ${toward.name} · ${near}` : near.charAt(0).toUpperCase() + near.slice(1)
}

export function FleetLiveView({ buses, routes, stops, nowMs }: FleetLiveViewProps) {
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const onSelect = useCallback((id: number) => setSelectedId(id), [])

  const states = buses.map((b) => b.state)
  const transmitting = buses.filter((b) => b.state !== 'apagado').length
  const loopsToday = buses.reduce((sum, b) => sum + b.loops.length, 0)
  const alerts = useMemo(
    () => buses.filter((b) => b.state === 'fuera_de_ruta' || b.state === 'sin_senal'),
    [buses]
  )
  const selected = buses.find((b) => b.id === selectedId) ?? null

  return (
    <section aria-labelledby="fleet-live-title">
      <h2 className="fleet-title" id="fleet-live-title">{liveHeadline(states)}</h2>
      <p className="fleet-sub">
        Posiciones en vivo del GPS de los motoristas. Hora: {formatClock(nowMs)}.
      </p>

      <div className="fleet-kpis">
        <div className="fleet-kpi">
          <b>{transmitting} / {buses.length}</b>
          <span>transmitiendo ahora</span>
        </div>
        <div className="fleet-kpi">
          <b>{loopsToday}</b>
          <span>vueltas hoy</span>
        </div>
        <div className={`fleet-kpi ${alerts.length > 0 ? 'fleet-kpi--warn' : ''}`}>
          <b>{alerts.length}</b>
          <span>{alerts.length === 1 ? 'alerta abierta' : 'alertas abiertas'}</span>
        </div>
      </div>

      <div className="fleet-grid">
        <div className="fleet-card">
          <FleetMap routes={routes} stops={stops} buses={buses} selectedId={selectedId} onSelect={onSelect} />
          <p className="fleet-note">Toque un bus en el mapa o en la lista para ver su detalle.</p>
        </div>

        <div>
          {alerts.length > 0 && (
            <ul className="fleet-alerts" aria-label="Alertas">
              {alerts.map((bus) => (
                <li key={bus.id} className={`fleet-alert ${bus.state === 'fuera_de_ruta' ? 'fleet-alert--bad' : 'fleet-alert--late'}`}>
                  <b>{STATE_LABEL[bus.state]} · {unitTag(bus.id)}</b>
                  {bus.state === 'fuera_de_ruta'
                    ? `${bus.driverName ?? 'El motorista'} se salió del recorrido. ${describeWhere(bus, stops)}.`
                    : `La última señal llegó ${ago(bus.situation.ageSeconds)}.`}
                </li>
              ))}
            </ul>
          )}

          <div className="fleet-card">
            <h3>Unidades</h3>
            {buses.length === 0 && <p className="fleet-note">Todavía no hay buses asignados a esta empresa.</p>}
            <div className="fleet-list">
              {buses.map((bus) => (
                <button
                  type="button"
                  key={bus.id}
                  className={`fleet-row ${bus.id === selectedId ? 'fleet-row--selected' : ''}`}
                  aria-pressed={bus.id === selectedId}
                  onClick={() => setSelectedId(bus.id)}
                >
                  <span className={`fleet-tag ${bus.state === 'apagado' ? 'fleet-tag--off' : ''}`}>{unitTag(bus.id)}</span>
                  <span>
                    {bus.driverName ?? 'Sin motorista'} · {bus.label}
                    <small>{describeWhere(bus, stops)}</small>
                  </span>
                  <span className={`fleet-state ${STATE_CLASS[bus.state]}`}>{STATE_LABEL[bus.state]}</span>
                </button>
              ))}
            </div>

            {selected && (
              <div className="fleet-detail" aria-live="polite">
                <h4>{unitTag(selected.id)} · {selected.driverName ?? 'Sin motorista'}</h4>
                <dl className="fleet-facts">
                  <div><dt>Estado</dt><dd className={STATE_CLASS[selected.state]}>{STATE_LABEL[selected.state]}</dd></div>
                  <div><dt>Unidad</dt><dd>{selected.label}</dd></div>
                  <div><dt>Ruta</dt><dd>{selected.route?.name ?? '—'}</dd></div>
                  <div><dt>Vueltas hoy</dt><dd>{selected.loops.length} de {LOOPS_GOAL_PER_DAY}</dd></div>
                  <div>
                    <dt>Última vuelta</dt>
                    <dd>{selected.loops.length > 0 ? `salió ${formatClock(selected.loops[selected.loops.length - 1].departedMs)}` : '—'}</dd>
                  </div>
                  <div>
                    <dt>Última señal</dt>
                    <dd>{selected.status ? ago(selected.situation.ageSeconds) : '—'}</dd>
                  </div>
                  <div className="fleet-facts__wide"><dt>Dónde va</dt><dd>{describeWhere(selected, stops)}</dd></div>
                </dl>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
