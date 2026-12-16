import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetGeocodeState, searchPlaces } from './geocode'

function okResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200 })
}

describe('searchPlaces', () => {
  const fetchMock = vi.fn()

  beforeEach(() => {
    resetGeocodeState()
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('consulta Nominatim solo en El Salvador y devuelve lugares con nombre corto', async () => {
    fetchMock.mockResolvedValueOnce(
      okResponse([
        {
          place_id: 42,
          name: 'Metrocentro',
          display_name: 'Metrocentro, Boulevard de Los Héroes, San Salvador, El Salvador',
          lat: '13.7055',
          lon: '-89.2115',
        },
        { place_id: 43, display_name: 'Parque Cuscatlán, San Salvador', lat: '13.70', lon: '-89.20' },
        { place_id: 44, display_name: 'Roto', lat: 'x', lon: '-89.2' },
      ])
    )

    const res = await searchPlaces('Metrocentro')

    const url = new URL(String(fetchMock.mock.calls[0][0]))
    expect(url.hostname).toBe('nominatim.openstreetmap.org')
    expect(url.searchParams.get('countrycodes')).toBe('sv')
    expect(url.searchParams.get('q')).toBe('Metrocentro')
    expect(res).toEqual([
      { kind: 'place', id: 42, name: 'Metrocentro', lat: 13.7055, lng: -89.2115 },
      { kind: 'place', id: 43, name: 'Parque Cuscatlán', lat: 13.7, lng: -89.2 },
    ])
  })

  it('no consulta con menos de 3 letras', async () => {
    expect(await searchPlaces('  ab ')).toEqual([])
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('reusa la caché para la misma búsqueda sin importar tildes', async () => {
    fetchMock.mockResolvedValueOnce(okResponse([]))
    await searchPlaces('Catedral')
    await searchPlaces('CATÉDRAL')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('lanza error si el servicio responde mal', async () => {
    fetchMock.mockResolvedValueOnce(new Response('busy', { status: 503 }))
    await expect(searchPlaces('Metrocentro')).rejects.toThrow('503')
  })
})
