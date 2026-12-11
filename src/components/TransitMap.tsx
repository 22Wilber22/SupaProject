import { useEffect, useRef } from 'react'
import L from 'leaflet'
import type {
  DestinationRow,
  RouteRow,
  SignalStatus,
  StopRow,
  VehicleRow,
  VehicleStatusRow,
} from '../types/transit'

interface TransitMapProps {
  route: RouteRow | null
  stops: StopRow[]
  vehicle: VehicleRow | null
  vehicleStatus: VehicleStatusRow | null
  signalState: SignalStatus
  selectedStopId: number | null
  alightingStopId?: number | null
  selectedDestination?: DestinationRow | null
}

function makeTextEl(text: string, className: string): HTMLSpanElement {
  const el = document.createElement('span')
  el.className = className
  el.textContent = text
  return el
}

export function TransitMap({
  route,
  stops,
  vehicle,
  vehicleStatus,
  signalState,
  selectedStopId,
  alightingStopId = null,
  selectedDestination = null,
}: TransitMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const staticLayerRef = useRef<L.LayerGroup | null>(null)
  const busLayerRef = useRef<L.LayerGroup | null>(null)
  const fittedRouteIdRef = useRef<number | null>(null)

  useEffect(() => {
    const el = containerRef.current
    if (!el || mapRef.current) return

    const map = L.map(el, {
      center: [13.6998, -89.2225],
      zoom: 14,
      zoomControl: true,
    })

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map)

    staticLayerRef.current = L.layerGroup().addTo(map)
    busLayerRef.current = L.layerGroup().addTo(map)
    mapRef.current = map

    return () => {
      map.remove()
      mapRef.current = null
      staticLayerRef.current = null
      busLayerRef.current = null
      fittedRouteIdRef.current = null
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    const layer = staticLayerRef.current
    if (!map || !layer) return

    layer.clearLayers()

    if (route && route.path.length > 0) {
      const polyline = L.polyline(route.path, {
        color: '#0f766e',
        weight: 5,
        opacity: 0.85,
      }).addTo(layer)

      if (fittedRouteIdRef.current !== route.id) {
        map.fitBounds(polyline.getBounds(), { padding: [28, 28] })
        fittedRouteIdRef.current = route.id
      }
    }

    for (const stop of stops) {
      const isSelected = stop.id === selectedStopId
      const isAlighting = stop.id === alightingStopId
      const roleClass = isSelected
        ? 'stop-pin--boarding'
        : isAlighting
          ? 'stop-pin--alighting'
          : ''

      const icon = L.divIcon({
        className: 'stop-pin-wrapper',
        html: `<span class="stop-pin ${roleClass}">${Number(stop.seq)}</span>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      })

      const marker = L.marker([stop.lat, stop.lng], { icon }).addTo(layer)
      marker.bindTooltip(makeTextEl(`${stop.seq}. ${stop.name}`, 'map-tooltip'), {
        direction: 'top',
        offset: [0, -12],
      })
    }

    if (selectedDestination) {
      const destIcon = L.divIcon({
        className: 'dest-pin-wrapper',
        html: '<span class="dest-pin" aria-hidden="true">D</span>',
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      })
      const destMarker = L.marker(
        [selectedDestination.lat, selectedDestination.lng],
        { icon: destIcon }
      ).addTo(layer)
      destMarker.bindTooltip(
        makeTextEl(selectedDestination.name, 'map-tooltip'),
        { direction: 'top', offset: [0, -12] }
      )
    }
  }, [route, stops, selectedStopId, alightingStopId, selectedDestination])

  useEffect(() => {
    const layer = busLayerRef.current
    if (!layer) return

    layer.clearLayers()

    if (
      signalState === 'inactive' ||
      !vehicleStatus ||
      vehicleStatus.lat == null ||
      vehicleStatus.lng == null
    ) {
      return
    }

    const busClass = signalState === 'stale' ? 'bus-pin--stale' : 'bus-pin--live'
    const busIcon = L.divIcon({
      className: 'bus-pin-wrapper',
      html: `<span class="bus-pin ${busClass}">M1</span>`,
      iconSize: [36, 36],
      iconAnchor: [18, 18],
    })

    const label = vehicle?.public_label ?? 'Micro 1'
    const stateText = signalState === 'stale' ? 'señal caducada' : 'en vivo'
    const marker = L.marker([vehicleStatus.lat, vehicleStatus.lng], {
      icon: busIcon,
      zIndexOffset: 500,
    }).addTo(layer)

    marker.bindTooltip(makeTextEl(`${label} (${stateText})`, 'map-tooltip'), {
      direction: 'top',
      offset: [0, -16],
    })
  }, [vehicle, vehicleStatus, signalState])

  return (
    <div className="map-shell">
      <div
        ref={containerRef}
        className="map-canvas"
        role="region"
        aria-label="Mapa de ruta, paradas y ubicación del micro"
      />
      <div className="map-legend" aria-hidden="true">
        <span className="legend-item">
          <i className="dot dot--route" /> Ruta
        </span>
        <span className="legend-item">
          <i className="dot dot--boarding" /> Subida
        </span>
        <span className="legend-item">
          <i className="dot dot--bus" /> Micro 1
        </span>
      </div>
    </div>
  )
}
