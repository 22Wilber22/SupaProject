import { useEffect, useRef } from 'react'
import L from 'leaflet'
import type {
  RouteRow,
  SignalStatus,
  StopRow,
  VehicleRow,
  VehicleStatusRow,
} from '../types/transit'

interface MapPlaceMarker {
  name: string
  lat: number
  lng: number
}

interface TransitMapProps {
  route: RouteRow | null
  stops: StopRow[]
  vehicle: VehicleRow | null
  vehicleStatus: VehicleStatusRow | null
  signalState: SignalStatus
  selectedStopId: number | null
  alightingStopId?: number | null
  selectedDestination?: MapPlaceMarker | null
  variant?: 'full' | 'mini'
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
  variant = 'full',
}: TransitMapProps) {
  const isMini = variant === 'mini'
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const staticLayerRef = useRef<L.LayerGroup | null>(null)
  const busLayerRef = useRef<L.LayerGroup | null>(null)
  const fittedKeyRef = useRef<string | null>(null)

  useEffect(() => {
    const el = containerRef.current
    if (!el || mapRef.current) return

    const map = L.map(el, {
      center: [13.6998, -89.2225],
      zoom: 14,
      zoomControl: !isMini,
      attributionControl: !isMini,
      dragging: !isMini,
      scrollWheelZoom: !isMini,
      doubleClickZoom: !isMini,
      touchZoom: !isMini,
      boxZoom: !isMini,
      keyboard: !isMini,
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
      fittedKeyRef.current = null
    }
  }, [isMini])

  useEffect(() => {
    const map = mapRef.current
    const layer = staticLayerRef.current
    if (!map || !layer) return

    layer.clearLayers()

    const boundsPoints: [number, number][] = []

    if (route && route.path.length > 0) {
      L.polyline(route.path, {
        color: '#0f766e',
        weight: isMini ? 4 : 5,
        opacity: 0.85,
      }).addTo(layer)
      boundsPoints.push(...route.path)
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

      const marker = L.marker([stop.lat, stop.lng], {
        icon,
        interactive: !isMini,
      }).addTo(layer)
      if (!isMini) {
        marker.bindTooltip(makeTextEl(`${stop.seq}. ${stop.name}`, 'map-tooltip'), {
          direction: 'top',
          offset: [0, -12],
        })
      }
      if (isMini) {
        boundsPoints.push([stop.lat, stop.lng])
      }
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
        { icon: destIcon, interactive: !isMini }
      ).addTo(layer)
      if (!isMini) {
        destMarker.bindTooltip(
          makeTextEl(selectedDestination.name, 'map-tooltip'),
          { direction: 'top', offset: [0, -12] }
        )
      }
    }

    const fitKey = `${route?.id ?? 'none'}:${
      isMini ? stops.map((s) => s.id).join(',') : 'full'
    }`
    if (boundsPoints.length > 0 && fittedKeyRef.current !== fitKey) {
      map.fitBounds(L.latLngBounds(boundsPoints), {
        padding: isMini ? [18, 18] : [28, 28],
      })
      fittedKeyRef.current = fitKey
    }
  }, [route, stops, selectedStopId, alightingStopId, selectedDestination, isMini])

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
      interactive: !isMini,
    }).addTo(layer)

    if (!isMini) {
      marker.bindTooltip(makeTextEl(`${label} (${stateText})`, 'map-tooltip'), {
        direction: 'top',
        offset: [0, -16],
      })
    }
  }, [vehicle, vehicleStatus, signalState, isMini])

  return (
    <div className={`map-shell ${isMini ? 'map-shell--mini' : ''}`}>
      <div
        ref={containerRef}
        className={`map-canvas ${isMini ? 'map-canvas--mini' : ''}`}
        role="region"
        aria-label={
          isMini
            ? 'Minimapa de paradas favoritas y ubicación del micro'
            : 'Mapa de ruta, paradas y ubicación del micro'
        }
      />
      {!isMini && (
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
      )}
    </div>
  )
}
