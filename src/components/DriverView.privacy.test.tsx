// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DriverView } from './DriverView'
import type { RouteRow } from '../types/transit'

const mock = vi.hoisted(() => ({
  has: vi.fn(), save: vi.fn(), withdraw: vi.fn(), remove: vi.fn(), live: vi.fn(), driver: vi.fn(),
  authChange: null as null | ((event: string, session: unknown) => void),
}))
const session = { user: { id: 'one', email: 'ana@demo.sv' } }
vi.mock('../lib/consentApi', () => ({
  hasLocationConsent: mock.has, saveLocationConsent: mock.save, withdrawLocationConsent: mock.withdraw,
}))
vi.mock('../lib/liveApi', () => ({ publishLivePosition: mock.live }))
vi.mock('../lib/trailApi', () => ({ sendTrailPoints: async () => true }))
vi.mock('../lib/supabase', () => ({ supabase: {
  auth: {
    getSession: async () => ({ data: { session } }),
    onAuthStateChange: (cb: (event: string, session: unknown) => void) => {
      mock.authChange = cb
      return { data: { subscription: { unsubscribe() {} } } }
    },
    signOut: async () => ({}),
  },
  from: (table: string) => table === 'drivers'
    ? { select: () => ({ abortSignal: () => ({ maybeSingle: mock.driver }) }) }
    : { update: () => ({ eq: () => ({ select: () => ({ single: async () => ({ data: null, error: { message: 'x' } }) }) }) }) },
} }))

const route: RouteRow = { id: 2, name: 'Ruta 102', direction: 'Hacia La Libertad', path: [[13.69, -89.2], [13.68, -89.24]] }
const watchPosition = vi.fn(() => 1)
const clearWatch = vi.fn()
let container: HTMLDivElement
let root: Root

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  mock.has.mockResolvedValue(false)
  mock.save.mockResolvedValue(true)
  mock.withdraw.mockResolvedValue(true)
  mock.live.mockResolvedValue(true)
  mock.driver.mockResolvedValue({ data: { user_id: 'one', display_name: 'Ana', vehicle_id: 2 }, error: null })
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { watchPosition, clearWatch } })
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})
afterEach(() => { act(() => root.unmount()); container.remove(); vi.clearAllMocks() })

const button = (text: string) => Array.from(container.querySelectorAll('button')).find(b => b.textContent?.trim() === text)!
const click = (text: string) => act(async () => button(text).click())

async function open() {
  await act(async () => {
    root.render(<DriverView routes={[route]} route={route} vehicle={{ id: 2, route_id: 2, public_label: 'Micro 2' }}
      vehicleStatus={null} onStatusSaved={() => {}} />)
  })
}
async function share() {
  await open()
  await click('Confirmar ruta')
  await click('Compartir ubicación')
}

it('sin permiso previo muestra el aviso y no lee el GPS', async () => {
  await share()
  expect(container.textContent).toContain('Antes de compartir tu ubicación')
  expect(container.textContent).toContain('Quién la ve')
  expect(watchPosition).not.toHaveBeenCalled()
})

it('al aceptar guarda el permiso y recién entonces comparte', async () => {
  await share()
  await click('Acepto y comparto')
  expect(mock.save).toHaveBeenCalledTimes(1)
  expect(watchPosition).toHaveBeenCalledTimes(1)
  expect(container.textContent).not.toContain('Antes de compartir tu ubicación')
})

it('«Ahora no» no guarda nada ni comparte', async () => {
  await share()
  await click('Ahora no')
  expect(mock.save).not.toHaveBeenCalled()
  expect(watchPosition).not.toHaveBeenCalled()
})

it('si el permiso no se pudo guardar, no comparte', async () => {
  mock.save.mockResolvedValue(false)
  await share()
  await click('Acepto y comparto')
  expect(watchPosition).not.toHaveBeenCalled()
  expect(container.querySelector('[role="alert"]')?.textContent).toContain('no se compartió nada')
})

it('con el permiso ya dado comparte directo, y retirarlo corta el GPS y lo vuelve a pedir', async () => {
  mock.has.mockResolvedValue(true)
  await share()
  expect(watchPosition).toHaveBeenCalledTimes(1)
  await click('Retirar permiso de ubicación')
  expect(clearWatch).toHaveBeenCalled()
  expect(mock.withdraw).toHaveBeenCalledWith('one')
  await click('Compartir ubicación')
  expect(container.textContent).toContain('Antes de compartir tu ubicación')
  expect(watchPosition).toHaveBeenCalledTimes(1)
})
