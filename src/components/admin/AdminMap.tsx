import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { theme } from '../../lib/theme'
import type { StopDraft } from '../../lib/adminRoutes'

export type AdminMapMode = 'trazado' | 'paradas'

interface AdminMapProps {
  mode: AdminMapMode
  path: [number, number][]
  stops: StopDraft[]
  /** Otras rutas, en gris, como referencia. */
  otherPaths: [number, number][][]
  selectedStop: number | null
  /** Cuando cambia, el mapa se vuelve a encuadrar (p. ej. al abrir otra ruta). */
  fitKey: string
  onMapClick: (lat: number, lng: number) => void
  onPathPointMove: (index: number, lat: number, lng: number) => void
  onPathPointRemove: (index: number) => void
  onStopMove: (index: number, lat: number, lng: number) => void
  onSelectStop: (index: number) => void
}

/** Texto siempre con textContent: los nombres los escribe una persona. */
function textEl(text: string, className: string): HTMLSpanElement {
  const el = document.createElement('span')
  el.className = className
  el.textContent = text
  return el
}

const VERTEX_ICON = L.divIcon({
  className: 'admin-vertex-wrapper',
  html: '<span class="admin-vertex"></span>',
  iconSize: [18, 18],
  iconAnchor: [9, 9],
})

function stopIcon(number: number, selected: boolean): L.DivIcon {
  return L.divIcon({
    className: 'admin-stop-wrapper',
    html: textEl(String(number), `admin-stop ${selected ? 'admin-stop--selected' : ''}`),
    iconSize: [30, 30],
    iconAnchor: [15, 15],
  })
}

export function AdminMap({
  mode,
  path,
  stops,
  otherPaths,
  selectedStop,
  fitKey,
  onMapClick,
  onPathPointMove,
  onPathPointRemove,
  onStopMove,
  onSelectStop,
}: AdminMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const refLayerRef = useRef<L.LayerGroup | null>(null)
  const editLayerRef = useRef<L.LayerGroup | null>(null)
  const fittedRef = useRef<string | null>(null)

  // Los handlers cambian en cada render; el mapa lee siempre el último.
  const handlers = useRef({ onMapClick, onPathPointMove, onPathPointRemove, onStopMove, onSelectStop })
  handlers.current = { onMapClick, onPathPointMove, onPathPointRemove, onStopMove, onSelectStop }

  useEffect(() => {
    const el = containerRef.current
    if (!el || mapRef.current) return
    const map = L.map(el, { center: [13.6998, -89.2225], zoom: 13, doubleClickZoom: false })
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map)
    refLayerRef.current = L.layerGroup().addTo(map)
    editLayerRef.current = L.layerGroup().addTo(map)
    map.on('click', (e: L.LeafletMouseEvent) => {
      handlers.current.onMapClick(e.latlng.lat, e.latlng.lng)
    })
    mapRef.current = map

    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => map.invalidateSize({ pan: false }))
        : null
    observer?.observe(el)

    return () => {
      observer?.disconnect()
      map.remove()
      mapRef.current = null
      refLayerRef.current = null
      editLayerRef.current = null
      fittedRef.current = null
    }
  }, [])

  useEffect(() => {
    const layer = refLayerRef.current
    if (!layer) return
    layer.clearLayers()
    for (const other of otherPaths) {
      if (other.length < 2) continue
      L.polyline(other, {
        color: theme.off,
        weight: 3,
        opacity: 0.45,
        interactive: false,
      }).addTo(layer)
    }
  }, [otherPaths])

  useEffect(() => {
    const map = mapRef.current
    const layer = editLayerRef.current
    if (!map || !layer) return
    layer.clearLayers()

    if (path.length >= 2) {
      L.polyline(path, {
        color: theme.primary,
        weight: 6,
        opacity: 0.9,
        interactive: false,
      }).addTo(layer)
    }

    if (mode === 'trazado') {
      path.forEach(([lat, lng], index) => {
        const marker = L.marker([lat, lng], {
          icon: VERTEX_ICON,
          draggable: true,
          keyboard: false,
          title: `Punto ${index + 1}. Arrastrá para mover; clic derecho para quitar.`,
        }).addTo(layer)
        marker.on('dragend', () => {
          const p = marker.getLatLng()
          handlers.current.onPathPointMove(index, p.lat, p.lng)
        })
        marker.on('contextmenu', () => handlers.current.onPathPointRemove(index))
      })
    }

    stops.forEach((stop, index) => {
      const marker = L.marker([stop.lat, stop.lng], {
        icon: stopIcon(index + 1, index === selectedStop),
        draggable: mode === 'paradas',
        zIndexOffset: 500,
      }).addTo(layer)
      marker.bindTooltip(textEl(stop.name || 'Sin nombre', 'map-tooltip'), {
        direction: 'top',
        offset: [0, -14],
      })
      marker.on('click', (e: L.LeafletMouseEvent) => {
        L.DomEvent.stopPropagation(e)
        handlers.current.onSelectStop(index)
      })
      marker.on('dragend', () => {
        const p = marker.getLatLng()
        handlers.current.onStopMove(index, p.lat, p.lng)
      })
    })

    if (fittedRef.current !== fitKey) {
      const points: L.LatLngExpression[] = [
        ...path,
        ...stops.map((s) => [s.lat, s.lng] as [number, number]),
      ]
      if (points.length >= 2) {
        map.fitBounds(L.latLngBounds(points), { padding: [30, 30], maxZoom: 16 })
      }
      fittedRef.current = fitKey
    }
  }, [mode, path, stops, selectedStop, fitKey])

  return (
    <div className="map-shell admin-map-shell">
      <div
        ref={containerRef}
        className={`admin-map-canvas admin-map-canvas--${mode}`}
        role="application"
        aria-label={
          mode === 'trazado'
            ? 'Mapa: hacé clic para agregar puntos al trazado'
            : 'Mapa: hacé clic para agregar una parada'
        }
      />
    </div>
  )
}

export default AdminMap
