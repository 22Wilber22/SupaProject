/**
 * Pantalla actual guardada en el historial del navegador (history.state).
 * Así el botón atrás del celular vuelve a la pantalla anterior en vez de salir
 * de la app. No usa localStorage: vive solo en la pestaña abierta.
 */
import type { PlaceSearchResult } from '../types/transit'

export type AppMode = 'home' | 'passenger' | 'driver'
export type PassengerTab = 'inicio' | 'mapa' | 'perfil'

export interface ScreenState {
  mode: AppMode
  tab: PassengerTab
}

export const HOME_SCREEN: ScreenState = { mode: 'home', tab: 'inicio' }

/** Clave dentro de history.state, para no pisar lo que guarden otros. */
export const HISTORY_KEY = 'cuantoFalta'

const MODES: readonly AppMode[] = ['home', 'passenger', 'driver']
const TABS: readonly PassengerTab[] = ['inicio', 'mapa', 'perfil']

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : null
}

/** Lee la pantalla de un history.state; cualquier dato raro vuelve al inicio. */
export function readScreen(historyState: unknown): ScreenState {
  const saved = asRecord(asRecord(historyState)?.[HISTORY_KEY])
  if (!saved) return HOME_SCREEN
  const mode = MODES.find((m) => m === saved.mode)
  const tab = TABS.find((t) => t === saved.tab)
  if (!mode) return HOME_SCREEN
  return { mode, tab: tab ?? 'inicio' }
}

export function sameScreen(a: ScreenState, b: ScreenState): boolean {
  return a.mode === b.mode && a.tab === b.tab
}

/**
 * Mezcla nuestros datos con el history.state existente sin borrar lo ajeno
 * ni lo que ya guardamos (pantalla, parada y destino se escriben por separado).
 */
export function withAppState(historyState: unknown, appState: object): Record<string, unknown> {
  const current = asRecord(historyState) ?? {}
  return { ...current, [HISTORY_KEY]: { ...(asRecord(current[HISTORY_KEY]) ?? {}), ...appState } }
}

/** Parada elegida a mano y destino del pasajero, para no perderlos al recargar. */
export interface TripState {
  stopId: number | null
  place: { routeId: number; place: PlaceSearchResult } | null
}

const PLACE_KINDS: readonly PlaceSearchResult['kind'][] = ['destination', 'stop', 'place']
const MAX_PLACE_NAME = 200

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

function readPlace(value: unknown): TripState['place'] {
  const saved = asRecord(value)
  const place = asRecord(saved?.place)
  if (!saved || !place || !isFiniteNumber(saved.routeId)) return null
  const kind = PLACE_KINDS.find((k) => k === place.kind)
  const { id, name, lat, lng } = place
  if (
    !kind ||
    !isFiniteNumber(id) ||
    typeof name !== 'string' ||
    name.trim() === '' ||
    name.length > MAX_PLACE_NAME ||
    !isFiniteNumber(lat) ||
    !isFiniteNumber(lng) ||
    Math.abs(lat) > 90 ||
    Math.abs(lng) > 180
  ) {
    return null
  }
  return { routeId: saved.routeId, place: { kind, id, name, lat, lng } }
}

/**
 * Lee parada y destino guardados en history.state. Vive solo en esta pestaña:
 * no va a localStorage ni a Supabase, y se olvida al cerrarla.
 */
export function readTrip(historyState: unknown): TripState {
  const saved = asRecord(asRecord(historyState)?.[HISTORY_KEY])
  return {
    stopId: isFiniteNumber(saved?.stopId) ? saved.stopId : null,
    place: readPlace(saved?.place),
  }
}
