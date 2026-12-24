import { LOOPS_GOAL_PER_DAY, averageLoopMinutes, formatClock, unitTag } from '../../lib/fleet'
import type { FleetBusView } from './FleetLiveView'

interface FleetLoopsViewProps {
  buses: FleetBusView[]
  nowMs: number
}

/** Bus con menos vueltas entre los que ya hicieron alguna o están trabajando. */
function behind(buses: FleetBusView[]): FleetBusView | null {
  const working = buses.filter((b) => b.loops.length > 0 || b.state !== 'apagado')
  if (working.length < 2) return null
  const min = Math.min(...working.map((b) => b.loops.length))
  const max = Math.max(...working.map((b) => b.loops.length))
  if (min === max) return null
  return working.find((b) => b.loops.length === min) ?? null
}

export function FleetLoopsView({ buses, nowMs }: FleetLoopsViewProps) {
  const total = buses.reduce((sum, b) => sum + b.loops.length, 0)
  const withLoops = buses.filter((b) => b.loops.length > 0)
  const average = withLoops.length > 0 ? total / withLoops.length : 0
  const late = behind(buses)

  const title =
    total === 0
      ? 'Todavía no hay vueltas completas hoy'
      : `${total} ${total === 1 ? 'vuelta' : 'vueltas'} hoy${late ? `; la ${unitTag(late.id)} va atrás` : ''}`

  return (
    <section aria-labelledby="fleet-loops-title">
      <h2 className="fleet-title" id="fleet-loops-title">{title}</h2>
      <p className="fleet-sub">
        {total > 0
          ? `Promedio de ${average.toFixed(1)} vueltas por bus hasta las ${formatClock(nowMs)}.`
          : 'Una vuelta cuenta cuando el bus sale de una terminal, llega a la otra y regresa.'}
      </p>
      <p className="fleet-legend">
        Cada hora es una salida de terminal. Meta: {LOOPS_GOAL_PER_DAY} vueltas por bus al día.
      </p>

      <ul className="fleet-vlist">
        {buses.map((bus) => {
          const avg = averageLoopMinutes(bus.loops)
          const pct = Math.min(100, Math.round((bus.loops.length / LOOPS_GOAL_PER_DAY) * 100))
          return (
            <li key={bus.id} className="fleet-v">
              <div>
                <b>{unitTag(bus.id)}</b> · {bus.driverName ?? 'Sin motorista'}
                <small>{avg != null ? `Vuelta promedio: ${avg} min` : bus.label}</small>
              </div>
              <div className="fleet-v__n">
                {bus.loops.length}
                <span>{bus.loops.length === 1 ? 'vuelta' : 'vueltas'}</span>
              </div>
              <div className="fleet-v__chips">
                <div className="fleet-chips">
                  {bus.loops.length === 0 ? (
                    <span className="fleet-note">Sin vueltas hoy</span>
                  ) : (
                    bus.loops.map((loop) => (
                      <span key={loop.departedMs} className="fleet-chip" title={`Tardó ${loop.minutes} min`}>
                        {formatClock(loop.departedMs)}
                      </span>
                    ))
                  )}
                </div>
                <div
                  className="fleet-bar"
                  role="progressbar"
                  aria-label={`${unitTag(bus.id)}: ${bus.loops.length} de ${LOOPS_GOAL_PER_DAY} vueltas`}
                  aria-valuemin={0}
                  aria-valuemax={LOOPS_GOAL_PER_DAY}
                  aria-valuenow={bus.loops.length}
                >
                  <i style={{ width: `${pct}%` }} />
                </div>
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
