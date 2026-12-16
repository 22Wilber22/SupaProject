import type { PlaceSearchResult } from '../types/transit'
import { normalizeSearchText } from './transit'

/**
 * Búsqueda de lugares en el mapa (OpenStreetMap / Nominatim).
 * Política de uso de Nominatim: nada de autocompletar por tecla, máximo 1 petición
 * por segundo y cancelar la anterior. Solo se busca a pedido del pasajero.
 */
const NOMINATIM_SEARCH_URL = 'https://nominatim.openstreetmap.org/search'
// Caja aproximada del Gran San Salvador; sesga resultados sin excluir el resto del país.
const SAN_SALVADOR_VIEWBOX = '-89.40,13.80,-89.10,13.60'
const MAX_RESULTS = 5

export const MIN_QUERY_LENGTH = 3
export const MIN_INTERVAL_MS = 1000

export type GeocodeStatus = 'ok' | 'error' | 'too_short' | 'aborted'

export interface GeocodeOutcome {
  status: GeocodeStatus
  results: PlaceSearchResult[]
}

interface NominatimItem {
  place_id?: number
  lat?: string
  lon?: string
  display_name?: string
}

const cache = new Map<string, PlaceSearchResult[]>()
let lastRequestAt = Number.NEGATIVE_INFINITY
let inflight: AbortController | null = null

function buildSearchUrl(query: string): string {
  const params = new URLSearchParams({
    format: 'jsonv2',
    q: query,
    countrycodes: 'sv',
    viewbox: SAN_SALVADOR_VIEWBOX,
    bounded: '0',
    limit: String(MAX_RESULTS),
    'accept-language': 'es',
  })
  return `${NOMINATIM_SEARCH_URL}?${params.toString()}`
}

function toPlace(item: NominatimItem): PlaceSearchResult | null {
  const lat = Number(item.lat)
  const lng = Number(item.lon)
  const name = item.display_name?.split(',')[0]?.trim()
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !name || item.place_id == null) {
    return null
  }
  // Id negativo para no chocar con ids de destinos y paradas de Supabase.
  return { kind: 'place', id: -Math.abs(item.place_id), name, lat, lng }
}

function waitFor(ms: number, signal: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    function onAbort() {
      clearTimeout(timer)
      reject(new DOMException('Aborted', 'AbortError'))
    }
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

/** Busca con detalle del resultado, para que la UI distinga "sin resultados" de "falló la red". */
export async function geocodePlaces(
  query: string,
  signal?: AbortSignal
): Promise<GeocodeOutcome> {
  const key = normalizeSearchText(query)
  if (key.length < MIN_QUERY_LENGTH) return { status: 'too_short', results: [] }

  const cached = cache.get(key)
  if (cached) return { status: 'ok', results: cached }

  inflight?.abort()
  const controller = new AbortController()
  inflight = controller
  const abortFromCaller = () => controller.abort()
  signal?.addEventListener('abort', abortFromCaller, { once: true })
  if (signal?.aborted) controller.abort()

  try {
    await waitFor(lastRequestAt + MIN_INTERVAL_MS - Date.now(), controller.signal)
    lastRequestAt = Date.now()
    const response = await fetch(buildSearchUrl(query.trim()), {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    })
    if (!response.ok) return { status: 'error', results: [] }
    const data: unknown = await response.json()
    const results = Array.isArray(data)
      ? data
          .map((item) => toPlace(item as NominatimItem))
          .filter((p): p is PlaceSearchResult => p !== null)
      : []
    cache.set(key, results)
    return { status: 'ok', results }
  } catch {
    return { status: controller.signal.aborted ? 'aborted' : 'error', results: [] }
  } finally {
    signal?.removeEventListener('abort', abortFromCaller)
    if (inflight === controller) inflight = null
  }
}

/** Busca lugares de El Salvador en el mapa. Ante cualquier fallo devuelve []. */
export async function searchPlaces(
  query: string,
  signal?: AbortSignal
): Promise<PlaceSearchResult[]> {
  return (await geocodePlaces(query, signal)).results
}

/** Solo para pruebas: limpia caché y límite de frecuencia. */
export function resetGeocodeState(): void {
  cache.clear()
  lastRequestAt = Number.NEGATIVE_INFINITY
  inflight?.abort()
  inflight = null
}
