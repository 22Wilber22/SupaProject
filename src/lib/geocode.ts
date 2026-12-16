import type { PlaceSearchResult } from '../types/transit'
import { normalizeSearchText } from './transit'

/** Mínimo de letras para consultar el mapa: evita búsquedas inútiles. */
export const MIN_GEOCODE_QUERY_LENGTH = 3

const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search'
/** Caja de San Salvador y alrededores: prioriza resultados cercanos sin excluir el resto del país. */
const SAN_SALVADOR_VIEWBOX = '-89.40,13.80,-89.10,13.60'
const MAX_RESULTS = 5
/** Política de Nominatim: como máximo una petición por segundo. */
const MIN_INTERVAL_MS = 1000

interface NominatimItem {
  place_id: number
  name?: string
  display_name: string
  lat: string
  lon: string
}

const cache = new Map<string, PlaceSearchResult[]>()
let lastRequestAt = 0

function shortName(item: NominatimItem): string {
  const fromName = item.name?.trim()
  if (fromName) return fromName
  return item.display_name.split(',')[0].trim()
}

function toPlace(item: NominatimItem): PlaceSearchResult | null {
  const lat = Number(item.lat)
  const lng = Number(item.lon)
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
  const name = shortName(item)
  if (!name) return null
  return { kind: 'place', id: item.place_id, name, lat, lng }
}

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (ms <= 0) return resolve()
    const timer = setTimeout(resolve, ms)
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer)
        reject(new DOMException('Aborted', 'AbortError'))
      },
      { once: true }
    )
  })
}

/**
 * Busca un lugar de El Salvador en OpenStreetMap (Nominatim).
 * Se llama solo al confirmar la búsqueda (Enter o botón), nunca por tecla.
 * Lanza AbortError si se cancela y Error si la red o el servicio fallan.
 */
export async function searchPlaces(
  query: string,
  signal?: AbortSignal
): Promise<PlaceSearchResult[]> {
  const key = normalizeSearchText(query)
  if (key.length < MIN_GEOCODE_QUERY_LENGTH) return []
  const cached = cache.get(key)
  if (cached) return cached

  await wait(lastRequestAt + MIN_INTERVAL_MS - Date.now(), signal)
  lastRequestAt = Date.now()

  const params = new URLSearchParams({
    format: 'jsonv2',
    q: query.trim(),
    countrycodes: 'sv',
    viewbox: SAN_SALVADOR_VIEWBOX,
    bounded: '0',
    limit: String(MAX_RESULTS),
    'accept-language': 'es',
  })
  const response = await fetch(`${NOMINATIM_URL}?${params.toString()}`, {
    signal,
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) throw new Error(`Nominatim respondió ${response.status}`)

  const data = (await response.json()) as NominatimItem[]
  const places = Array.isArray(data)
    ? data.map(toPlace).filter((p): p is PlaceSearchResult => p !== null)
    : []
  cache.set(key, places)
  return places
}

/** Solo para pruebas: limpia caché y ritmo de peticiones. */
export function resetGeocodeState(): void {
  cache.clear()
  lastRequestAt = 0
}
