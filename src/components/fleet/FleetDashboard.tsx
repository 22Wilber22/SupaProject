import { useMemo, useState } from 'react'
import { classifyBus, loopsByBus } from '../../lib/fleet'
import { useFleetData } from '../../hooks/useFleetData'
import { FleetLiveView, type FleetBusView } from './FleetLiveView'
import { FleetLoopsView } from './FleetLoopsView'

type FleetTab = 'en-vivo' | 'vueltas'

const TABS: { id: FleetTab; label: string }[] = [
  { id: 'en-vivo', label: 'En vivo' },
  { id: 'vueltas', label: 'Vueltas de hoy' },
]

export function FleetDashboard({ companyId }: { companyId: number }) {
  const [tab, setTab] = useState<FleetTab>('en-vivo')
  const { loading, error, realtimeState, buses, routes, stops, events, nowMs, reload } = useFleetData(companyId)

  const loops = useMemo(() => loopsByBus(events), [events])
  const lastEventByBus = useMemo(() => {
    const map = new Map<number, (typeof events)[number]>()
    for (const event of events) map.set(event.vehicle_id, event)
    return map
  }, [events])

  const views: FleetBusView[] = useMemo(
    () =>
      buses.map((bus) => {
        const route = routes.find((r) => r.id === bus.routeId) ?? null
        const situation = classifyBus(bus.status, route, stops, nowMs)
        return {
          ...bus,
          route,
          situation,
          state: situation.state,
          loops: loops.get(bus.id) ?? [],
          lastEvent: lastEventByBus.get(bus.id),
        }
      }),
    [buses, routes, stops, nowMs, loops, lastEventByBus]
  )

  if (loading) {
    return <p className="fleet-note" role="status">Cargando tus buses...</p>
  }

  if (error) {
    return (
      <div className="fleet-card">
        <p className="alert alert--error" role="alert">{error}</p>
        <button type="button" className="btn btn--primary" onClick={reload}>Reintentar</button>
      </div>
    )
  }

  return (
    <>
      <nav className="fleet-tabs" aria-label="Secciones del panel">
        {TABS.map((t) => (
          <button
            type="button"
            key={t.id}
            className="fleet-tab"
            aria-current={tab === t.id ? 'page' : undefined}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {realtimeState === 'error' && (
        <div className="alert alert--warn fleet-realtime" role="status">
          No estamos recibiendo posiciones en vivo. Lo que ves puede estar atrasado.
          <button type="button" className="link-btn" onClick={reload}>Reintentar</button>
        </div>
      )}

      {tab === 'en-vivo' ? (
        <FleetLiveView buses={views} routes={routes} stops={stops} nowMs={nowMs} />
      ) : (
        <FleetLoopsView buses={views} nowMs={nowMs} />
      )}
    </>
  )
}
