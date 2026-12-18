import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const mock = vi.hoisted(() => ({ session: vi.fn() }))
vi.mock('./supabase', () => ({
  supabaseUrl: 'https://demo.supabase.co',
  supabasePublishableKey: 'pk-demo',
  supabase: { auth: { getSession: mock.session } },
}))

import { publishLivePosition } from './liveApi'

const position = { vehicle_id: 7, lat: 13.7, lng: -89.22, source: 'gps' as const, is_active: true }
const fetchMock = vi.fn()

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock)
  mock.session.mockResolvedValue({ data: { session: { access_token: 'jwt-motorista' } } })
  fetchMock.mockResolvedValue(new Response(null, { status: 202 }))
})
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks() })

it('publica en el canal privado del bus con el token del motorista', async () => {
  expect(await publishLivePosition(position)).toBe(true)
  const [url, init] = fetchMock.mock.calls[0]
  expect(String(url)).toBe('https://demo.supabase.co/realtime/v1/api/broadcast/vehiculo%3A7/events/posicion?private=true')
  expect(init.method).toBe('POST')
  expect(init.headers).toMatchObject({ apikey: 'pk-demo', Authorization: 'Bearer jwt-motorista' })
  expect(JSON.parse(init.body)).toEqual(position)
})

it('sin sesión no intenta publicar', async () => {
  mock.session.mockResolvedValue({ data: { session: null } })
  expect(await publishLivePosition(position)).toBe(false)
  expect(fetchMock).not.toHaveBeenCalled()
})

it.each([401, 403, 500])('devuelve false si el servidor responde %s', async (status) => {
  fetchMock.mockResolvedValue(new Response('{"error":"Unauthorized"}', { status }))
  expect(await publishLivePosition(position)).toBe(false)
})

it('devuelve false si no hay red', async () => {
  fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
  expect(await publishLivePosition(position)).toBe(false)
})
