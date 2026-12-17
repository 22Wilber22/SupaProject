/**
 * Pantalla actual guardada en el historial del navegador (history.state).
 * Así el botón atrás del celular vuelve a la pantalla anterior en vez de salir
 * de la app. No usa localStorage: vive solo en la pestaña abierta.
 */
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

/** Mezcla nuestros datos con el history.state existente sin borrar lo ajeno. */
export function withAppState(historyState: unknown, appState: object): Record<string, unknown> {
  return { ...(asRecord(historyState) ?? {}), [HISTORY_KEY]: appState }
}
