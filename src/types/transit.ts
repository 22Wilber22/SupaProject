export type LocationSource = 'gps' | 'sim'

export interface RouteRow {
  id: number
  name: string
  direction: string
  path: [number, number][]
}

export interface StopRow {
  id: number
  route_id: number
  seq: number
  name: string
  lat: number
  lng: number
}

export interface DestinationRow {
  id: number
  name: string
  lat: number
  lng: number
}

export interface VehicleRow {
  id: number
  route_id: number
  public_label: string
}

export interface VehicleStatusRow {
  vehicle_id: number
  lat: number | null
  lng: number | null
  source: LocationSource
  is_active: boolean
  updated_at: string
}

export interface VehicleStatusUpdateInput {
  lat?: number | null
  lng?: number | null
  source?: LocationSource
  is_active: boolean
}

export interface DriverRow {
  user_id: string
  display_name: string
  vehicle_id: number
}

export type SignalStatus = 'live' | 'stale' | 'inactive'

export type ArrivalStatus = 'inactive' | 'stale' | 'passed' | 'arriving' | 'en_route'

export interface EtaEstimate {
  status: ArrivalStatus
  signalState: SignalStatus
  ageSeconds: number
  distanceMeters: number | null
  etaMinutes: number | null
  stopsRemaining: number | null
}

export interface TripPlan {
  valid: boolean
  boardingStop: StopRow
  alightingStop: StopRow
  destination: DestinationRow
  walkMeters: number
  stopsCount: number
  reason: string
  /** Por qué no hay viaje en bus: muy lejos, se llega caminando o el sentido no sirve. */
  failure?: 'far' | 'walk' | 'direction'
}

export interface FavoritaItem {
  stop_id: number
  route_id: number
  added_at: string
  uses: number
}

export interface PlaceSearchResult {
  /** 'place' = lugar encontrado en el mapa (OpenStreetMap), no viene de Supabase. */
  kind: 'destination' | 'stop' | 'place'
  id: number
  name: string
  lat: number
  lng: number
}
