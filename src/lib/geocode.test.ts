import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MIN_INTERVAL_MS, geocodePlaces, resetGeocodeState, searchPlaces } from './geocode'

const NOMINATIM_RESPONSE = [
  {
    place_id: 123,
    osm_id: 456,
    lat: '13.7056',
    lon: '-89.2148',
    display_name: 'Metrocentro, Boulevard de Los Héroes, San Salvador, El Salvador',
  },
  { place_id: 789, lat: 'no-es-numero', lon: '-89.2', display_name: 'Roto, X' },
]

function okResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('searchPlaces (Nominatim)', () => {
  let fetchMock: ReturnType<typeof vi.fn>

  beforeEach(() => {
    resetGeocodeState()
    fetchMock = vi.fn(async () => okResponse(NOMINATIM_RESPONSE))
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('mapea resultados a lugares con nombre corto y coordenadas numéricas', async () => {
    const results = await searchPlaces('Metrocentro')
    expect(results).toEqual([
      { kind: 'place', id: -123, name: 'Metrocentro', lat: 13.7056, lng: -89.2148 },
    ])

    const url = new URL(String(fetchMock.mock.calls[0][0]))
    expect(url.origin + url.pathname).toBe('https://nominatim.openstreetmap.org/search')
    expect(url.searchParams.get('q')).toBe('Metrocentro')
    expect(url.searchParams.get('format')).toBe('jsonv2')
    expect(url.searchParams.get('countrycodes')).toBe('sv')
    expect(url.searchParams.get('viewbox')).toBe('-89.40,13.80,-89.10,13.60')
    expect(url.searchParams.get('bounded')).toBe('0')
    expect(url.searchParams.get('limit')).toBe('5')
    expect(url.searchParams.get('accept-language')).toBe('es')
  })

  it('ignora textos de menos de 3 letras sin llamar a la red', async () => {
    expect(await searchPlaces('ab')).toEqual([])
    expect(await searchPlaces('  á ')).toEqual([])
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('devuelve [] si falla la red y lo marca como error', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    expect(await searchPlaces('Metrocentro')).toEqual([])

    fetchMock.mockResolvedValueOnce(new Response('', { status: 503 }))
    resetGeocodeState()
    const outcome = await geocodePlaces('Metrocentro')
    expect(outcome).toEqual({ status: 'error', results: [] })
  })

  it('usa la caché por texto normalizado', async () => {
    await searchPlaces('Metrocentro')
    const again = await searchPlaces('  METROCENTRO ')
    expect(again).toHaveLength(1)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('no hace más de una petición por segundo', async () => {
    vi.useFakeTimers()
    await searchPlaces('Metrocentro')
    expect(fetchMock).toHaveBeenCalledTimes(1)

    const second = searchPlaces('Plaza Mundo')
    await vi.advanceTimersByTimeAsync(MIN_INTERVAL_MS - 100)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(200)
    await second
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('cancela la búsqueda anterior al pedir otra', async () => {
    vi.useFakeTimers()
    await searchPlaces('Metrocentro')

    const first = geocodePlaces('Plaza Mundo')
    const second = geocodePlaces('Multiplaza')
    await vi.advanceTimersByTimeAsync(MIN_INTERVAL_MS)
    expect((await first).status).toBe('aborted')
    expect((await second).status).toBe('ok')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})
