import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { theme } from '../../lib/theme'
import { routeTerminals, unitTag, type FleetBus, type FleetBusState } from '../../lib/fleet'
import type { RouteRow, StopRow } from '../../types/transit'

export interface FleetMapBus extends FleetBus {
  state: FleetBusState
}

interface FleetMapProps {
  routes: RouteRow[]
  stops: StopRow[]
  buses: FleetMapBus[]
  selectedId: number | null
  onSelect: (busId: number) => void
}

/** Etiqueta del bus como elemento DOM con textContent: nada de la base de datos entra como HTML. */
export function busMarkerElement(bus: FleetMapBus, selected: boolean): HTMLElement {
  const el = document.createElement('span')
  el.className = `fleet-bus fleet-bus--${bus.state}${selected ? ' fleet-bus--selected' : ''}`
  const dot = document.createElement('span')
  dot.className = 'fleet-bus__dot'
  dot.setAttribute('aria-hidden', 'true')
  el.append(dot, document.createTextNode(unitTag(bus.id)))
  return el
}

// Leaflet mete un texto plano como HTML; un elemento con textContent no.
function textElement(text: string): HTMLElement {
  const el = document.createElement('span')
  el.textContent = text
  return el
}

export function FleetMap({ routes, stops, buses, selectedId, onSelect }: FleetMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const routeLayerRef = useRef<L.LayerGroup | null>(null)
  const busLayerRef = useRef<L.LayerGroup | null>(null)
  const fittedRef = useRef(false)

  useEffect(() => {
    const el = containerRef.current
    if (!el || mapRef.current) return
    const map = L.map(el, { center: [13.6998, -89.2225], zoom: 13, zoomControl: true })
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map)
    routeLayerRef.current = L.layerGroup().addTo(map)
    busLayerRef.current = L.layerGroup().addTo(map)
    mapRef.current = map

    const remeasure = () => map.invalidateSize({ pan: false })
    const frame = requestAnimationFrame(remeasure)
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(remeasure) : null
    observer?.observe(el)

    return () => {
      cancelAnimationFrame(frame)
      observer?.disconnect()
      map.remove()
      mapRef.current = null
      routeLayerRef.current = null
      busLayerRef.current = null
      fittedRef.current = false
    }
  }, [])

  // Trazados y terminales de las rutas de la empresa.
  useEffect(() => {
    const map = mapRef.current
    const layer = routeLayerRef.current
    if (!map || !layer) return
    layer.clearLayers()
    const bounds = L.latLngBounds([])
    for (const route of routes) {
      if (route.path.length < 2) continue
      const line = L.polyline(route.path, {
        color: theme.primary,
        weight: 6,
        opacity: 0.85,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(layer)
      bounds.extend(line.getBounds())
      for (const terminal of routeTerminals(stops, route.id)) {
        L.circleMarker([terminal.lat, terminal.lng], {
          radius: 7,
          color: theme.surface,
          weight: 3,
          fillColor: theme.primary,
          fillOpacity: 1,
        })
          .addTo(layer)
          .bindTooltip(textElement(terminal.name), { direction: 'top', offset: [0, -6] })
      }
    }
    if (!fittedRef.current && bounds.isValid()) {
      map.fitBounds(bounds, { padding: [24, 24] })
      fittedRef.current = true
    }
  }, [routes, stops])

  // Buses: se redibujan con cada señal.
  useEffect(() => {
    const layer = busLayerRef.current
    if (!layer) return
    layer.clearLayers()
    for (const bus of buses) {
      const s = bus.status
      if (!s || s.lat == null || s.lng == null || bus.state === 'apagado') continue
      const selected = bus.id === selectedId
      const icon = L.divIcon({
        className: 'fleet-bus-wrapper',
        html: busMarkerElement(bus, selected),
        iconSize: [64, 30],
        iconAnchor: [32, 15],
      })
      L.marker([s.lat, s.lng], {
        icon,
        zIndexOffset: selected ? 1000 : 0,
        title: `${unitTag(bus.id)} · ${bus.label}`,
        keyboard: true,
      })
        .addTo(layer)
        .on('click', () => onSelect(bus.id))
    }
  }, [buses, selectedId, onSelect])

  return (
    <div className="fleet-map">
      <div ref={containerRef} className="fleet-map__canvas" aria-label="Mapa de la flota en vivo" role="region" />
    </div>
  )
}

export default FleetMap
