import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import busIconUrl from '../assets/bus-light.svg'
import { theme } from '../lib/theme'
import { slicePathBetween } from '../lib/transit'
import { MIN_WALK_TO_MENTION_METERS, type Itinerary } from '../lib/tripPlanner'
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
  vehicle: VehicleRow | null
  vehicleStatus: VehicleStatusRow | null
  signalState: SignalStatus
  /** Única parada de subida visible en modo completo. */
  boardingStop: StopRow | null
  alightingStop?: StopRow | null
  selectedDestination?: MapPlaceMarker | null
  userPosition?: { lat: number; lng: number } | null
  simulated?: boolean
  /** Viaje planificado con una o más rutas; reemplaza el tramo de una sola ruta. */
  itinerary?: Itinerary | null
  /** Lista de paradas (usada por el minimapa de Inicio). */
  stops?: StopRow[]
  variant?: 'full' | 'mini'
}

function makeTextEl(text: string, className: string): HTMLSpanElement {
  const el = document.createElement('span')
  el.className = className
  el.textContent = text
  return el
}

const STOP_ICON = L.divIcon({
  className: 'stop-pin-wrapper',
  html: '<span class="stop-dot"></span>',
  iconSize: [22, 22],
  iconAnchor: [11, 11],
})

const LABEL = { permanent: true, className: 'map-label' } as const

/** Dibuja cada tramo del viaje y devuelve los puntos para encuadrar el mapa. */
function drawItinerary(layer: L.LayerGroup, itinerary: Itinerary): L.LatLngExpression[] {
  const focus: L.LatLngExpression[] = []
  let busNumber = 0
  let step = 0
  for (const leg of itinerary.legs) {
    if (leg.kind === 'walk') {
      if (leg.meters >= MIN_WALK_TO_MENTION_METERS) {
        dashedWalk([leg.from.lat, leg.from.lng], [leg.to.lat, leg.to.lng], '6 8').addTo(layer)
      }
      focus.push([leg.from.lat, leg.from.lng], [leg.to.lat, leg.to.lng])
      continue
    }
    const line = slicePathBetween(leg.route.path, leg.board, leg.alight)
    L.polyline(line, {
      color: busNumber === 0 ? theme.primary : theme.routeAlt,
      weight: 7,
      opacity: 0.95,
      lineCap: 'round',
      lineJoin: 'round',
    }).addTo(layer)
    busNumber += 1
    const marks: [typeof leg.board, string, L.Direction][] = [
      [leg.board, `${(step += 1)} · Subí a la ${leg.route.name}`, 'bottom'],
      [leg.alight, `${(step += 1)} · Bajá aquí`, 'top'],
    ]
    for (const [stop, label, direction] of marks) {
      L.marker([stop.lat, stop.lng], { icon: STOP_ICON, zIndexOffset: 300 })
        .addTo(layer)
        .bindTooltip(makeTextEl(label, 'map-tooltip'), {
          ...LABEL,
          direction,
          offset: [0, direction === 'top' ? -12 : 12],
        })
    }
    focus.push(...line)
  }
  return focus
}

function dashedWalk(from: L.LatLngExpression, to: L.LatLngExpression, dash: string) {
  return L.polyline([from, to], {
    color: theme.routeAlt,
    weight: 3,
    opacity: 0.85,
    dashArray: dash,
    lineCap: 'round',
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
  itinerary = null,
  stops = [],
  variant = 'full',
}: TransitMapProps) {
  const isMini = variant === 'mini'
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const staticLayerRef = useRef<L.LayerGroup | null>(null)
  const busLayerRef = useRef<L.LayerGroup | null>(null)
  const fittedKeyRef = useRef<string | null>(null)
  const lastFitRef = useRef<{ bounds: L.LatLngBounds; options: L.FitBoundsOptions } | null>(
    null
  )

  useEffect(() => {
    const el = containerRef.current
    if (!el || mapRef.current) return

    const map = L.map(el, {
      center: [13.6998, -89.2225],
      zoom: 14,
      zoomControl: false,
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

    // Leaflet mide el contenedor una sola vez al crearse. Si el tamaño cambia
    // después (carga diferida, barra de scroll, fuentes), los mosaicos quedan
    // corridos y se ve una franja gris. Se vuelve a medir y, en el minimapa
    // (que no se arrastra), se vuelve a encuadrar la ruta.
    const remeasure = () => {
      map.invalidateSize({ pan: false })
      const fit = lastFitRef.current
      if (isMini && fit) map.fitBounds(fit.bounds, fit.options)
    }
    const frame = requestAnimationFrame(remeasure)
    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(remeasure) : null
    observer?.observe(el)

    return () => {
      cancelAnimationFrame(frame)
      observer?.disconnect()
      map.remove()
      mapRef.current = null
      staticLayerRef.current = null
      busLayerRef.current = null
      fittedKeyRef.current = null
      lastFitRef.current = null
    }
  }, [isMini])

  useEffect(() => {
    const map = mapRef.current
    const layer = staticLayerRef.current
    if (!map || !layer) return

    layer.clearLayers()

    const plan = !isMini ? itinerary : null
    const hasTrip = Boolean(
      !plan && !isMini && boardingStop && alightingStop && route && route.path.length > 1
    )
    const routeLine = plan
      ? []
      : hasTrip && route && boardingStop && alightingStop
        ? slicePathBetween(route.path, boardingStop, alightingStop)
        : (route?.path ?? [])

    if (routeLine.length > 0) {
      L.polyline(routeLine, {
        color: theme.primary,
        weight: isMini ? 5 : 7,
        opacity: 0.95,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(layer)
    }

    const focus: L.LatLngExpression[] = plan ? drawItinerary(layer, plan) : []

    if (isMini) {
      for (const stop of stops) {
        const icon = L.divIcon({
          className: 'stop-pin-wrapper',
          html: `<span class="stop-pin">${Number(stop.seq)}</span>`,
          iconSize: [24, 24],
          iconAnchor: [12, 12],
        })
        L.marker([stop.lat, stop.lng], { icon, interactive: false }).addTo(layer)
        focus.push([stop.lat, stop.lng])
      }
    }

    if (!isMini && !plan && boardingStop) {
      const label = hasTrip ? '1 · Subí aquí' : `Subí en ${boardingStop.name}`
      L.marker([boardingStop.lat, boardingStop.lng], { icon: STOP_ICON, zIndexOffset: 300 })
        .addTo(layer)
        .bindTooltip(makeTextEl(label, 'map-tooltip'), {
          ...LABEL,
          direction: 'bottom',
          offset: [0, 12],
        })
      focus.push([boardingStop.lat, boardingStop.lng])
    }

    if (!isMini && hasTrip && alightingStop) {
      L.marker([alightingStop.lat, alightingStop.lng], { icon: STOP_ICON, zIndexOffset: 200 })
        .addTo(layer)
        .bindTooltip(makeTextEl('2 · Bajá aquí', 'map-tooltip'), {
          ...LABEL,
          direction: 'top',
          offset: [0, -12],
        })
      focus.push([alightingStop.lat, alightingStop.lng])
    }

    if (!isMini && selectedDestination) {
      const destLatLng: L.LatLngExpression = [
        selectedDestination.lat,
        selectedDestination.lng,
      ]
      if (hasTrip && alightingStop) {
        dashedWalk([alightingStop.lat, alightingStop.lng], destLatLng, '6 8').addTo(layer)
      }
      L.marker(destLatLng, {
        icon: L.divIcon({
          className: 'dest-pin-wrapper',
          html: '<span class="dest-pin" aria-hidden="true"></span>',
          iconSize: [16, 16],
          iconAnchor: [8, 8],
        }),
      })
        .addTo(layer)
        .bindTooltip(makeTextEl('Destino', 'map-tooltip'), {
          ...LABEL,
          direction: 'bottom',
          offset: [0, 10],
          className: 'map-label map-label--user',
        })
      focus.push(destLatLng)
    }

    if (!isMini && userPosition) {
      const userLatLng: L.LatLngExpression = [userPosition.lat, userPosition.lng]
      if (boardingStop && !plan) {
        dashedWalk(userLatLng, [boardingStop.lat, boardingStop.lng], '1 8').addTo(layer)
      }
      L.marker(userLatLng, {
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
          ...LABEL,
          direction: 'top',
          offset: [0, -14],
          className: 'map-label map-label--user',
        })
      focus.push(userLatLng)
    }

    const fitKey = isMini
      ? `mini:${route?.id ?? 'none'}:${stops.map((s) => s.id).join(',')}`
      : plan
        ? `plan:${plan.legs
            .map((leg) => (leg.kind === 'bus' ? `${leg.route.id}-${leg.board.id}-${leg.alight.id}` : 'w'))
            .join(',')}:${userPosition ? 'u' : ''}`
        : hasTrip
        ? `trip:${boardingStop?.id}:${alightingStop?.id}:${userPosition ? 'u' : ''}`
        : `route:${route?.id}:${userPosition ? 'u' : ''}`
    if (fittedKeyRef.current !== fitKey) {
      const bounds =
        plan || hasTrip || focus.length > 1
          ? L.latLngBounds([...focus, ...(plan || hasTrip ? [] : routeLine)])
          : routeLine.length > 0
            ? L.latLngBounds(routeLine)
            : null
      if (bounds && bounds.isValid()) {
        const options: L.FitBoundsOptions = {
          padding: isMini ? [18, 18] : [44, 44],
          maxZoom: 17,
        }
        map.fitBounds(bounds, options)
        lastFitRef.current = { bounds, options }
      }
      fittedKeyRef.current = fitKey
    }
  }, [
    route,
    boardingStop,
    alightingStop,
    selectedDestination,
    userPosition,
    itinerary,
    stops,
    isMini,
  ])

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
            ? 'Minimapa de paradas favoritas y el micro'
            : 'Mapa de la ruta, tu parada y el micro'
        }
      />
      {!isMini && simulated && <span className="map-badge">Posición simulada</span>}
      {!isMini && <span className="map-caption">Mapa de la ruta</span>}
    </div>
  )
}

export default TransitMap
