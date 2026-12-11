import { useEffect, useRef } from 'react'
import L from 'leaflet'
import busIconUrl from '../assets/bus-light.svg'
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
  vehicle: VehicleRow | null
  vehicleStatus: VehicleStatusRow | null
  signalState: SignalStatus
  /** Única parada de subida visible (la relevante para el pasajero). */
  boardingStop: StopRow | null
  alightingStop?: StopRow | null
  selectedDestination?: DestinationRow | null
  userPosition?: { lat: number; lng: number } | null
  simulated?: boolean
}

function makeTextEl(text: string, className: string): HTMLSpanElement {
  const el = document.createElement('span')
  el.className = className
  el.textContent = text
  return el
}

function stopIcon(seq: number, variant: 'boarding' | 'alighting'): L.DivIcon {
  return L.divIcon({
    className: 'stop-pin-wrapper',
    html: `<span class="stop-pin stop-pin--${variant}">${Number(seq)}</span>`,
    iconSize: [40, 40],
    iconAnchor: [20, 20],
  })
}

export function TransitMap({
  route,
  vehicle,
  vehicleStatus,
  signalState,
  boardingStop,
  alightingStop = null,
  selectedDestination = null,
  userPosition = null,
  simulated = false,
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
      zoomControl: false,
      attributionControl: true,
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
        color: '#146149',
        weight: 6,
        opacity: 0.9,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(layer)

      if (fittedRouteIdRef.current !== route.id) {
        map.fitBounds(polyline.getBounds(), { padding: [32, 32] })
        fittedRouteIdRef.current = route.id
      }
    }

    if (boardingStop) {
      L.marker([boardingStop.lat, boardingStop.lng], {
        icon: stopIcon(boardingStop.seq, 'boarding'),
        zIndexOffset: 300,
      })
        .addTo(layer)
        .bindTooltip(makeTextEl(`Subí aquí · ${boardingStop.name}`, 'map-tooltip'), {
          direction: 'top',
          offset: [0, -18],
          permanent: true,
          className: 'map-label',
        })
    }

    if (alightingStop && alightingStop.id !== boardingStop?.id) {
      L.marker([alightingStop.lat, alightingStop.lng], {
        icon: stopIcon(alightingStop.seq, 'alighting'),
        zIndexOffset: 200,
      })
        .addTo(layer)
        .bindTooltip(makeTextEl(`Bajá aquí · ${alightingStop.name}`, 'map-tooltip'), {
          direction: 'top',
          offset: [0, -18],
          permanent: true,
          className: 'map-label',
        })
    }

    if (selectedDestination) {
      L.marker([selectedDestination.lat, selectedDestination.lng], {
        icon: L.divIcon({
          className: 'dest-pin-wrapper',
          html: '<span class="dest-pin" aria-hidden="true"></span>',
          iconSize: [16, 16],
          iconAnchor: [8, 8],
        }),
      })
        .addTo(layer)
        .bindTooltip(makeTextEl(selectedDestination.name, 'map-tooltip'), {
          direction: 'bottom',
          offset: [0, 8],
          className: 'map-label',
        })
    }

    if (userPosition) {
      L.marker([userPosition.lat, userPosition.lng], {
        icon: L.divIcon({
          className: 'user-pin-wrapper',
          html: '<span class="user-pin" aria-hidden="true"></span>',
          iconSize: [36, 36],
          iconAnchor: [18, 18],
        }),
        zIndexOffset: 100,
      })
        .addTo(layer)
        .bindTooltip(makeTextEl('Tu ubicación', 'map-tooltip'), {
          direction: 'top',
          offset: [0, -14],
          permanent: true,
          className: 'map-label map-label--user',
        })
    }
  }, [route, boardingStop, alightingStop, selectedDestination, userPosition])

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
      html: `<span class="bus-pin ${busClass}"><img src="${busIconUrl}" alt="" width="16" height="20" /></span>`,
      iconSize: [36, 36],
      iconAnchor: [18, 18],
    })

    const label = vehicle?.public_label ?? 'Micro 1'
    const stateText = signalState === 'stale' ? 'señal caducada' : 'en vivo'
    L.marker([vehicleStatus.lat, vehicleStatus.lng], {
      icon: busIcon,
      zIndexOffset: 500,
    })
      .addTo(layer)
      .bindTooltip(makeTextEl(`${label} (${stateText})`, 'map-tooltip'), {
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
        aria-label="Mapa de la ruta, tu parada y el micro"
      />
      {simulated && <span className="map-badge">Posición simulada</span>}
    </div>
  )
}
