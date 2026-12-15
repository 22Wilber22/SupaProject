// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DriverView } from './DriverView'

const mock = vi.hoisted(() => ({ profile: vi.fn(), listener: vi.fn() }))
vi.mock('../lib/supabase', () => ({ supabase: {
  auth: {
    getSession: async () => ({ data: { session: { user: { id: 'one' } } } }),
    onAuthStateChange: (listener: unknown) => { mock.listener = listener as typeof mock.listener; return { data: { subscription: { unsubscribe() {} } } } },
  },
  from: () => ({ select: () => ({ abortSignal: () => ({ maybeSingle: mock.profile }) }) }),
} }))
let container: HTMLDivElement
let root: Root
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})
afterEach(() => { act(() => root.unmount()); container.remove(); vi.clearAllMocks() })
async function render() {
  await act(async () => { root.render(<DriverView routes={[]} route={null} vehicle={null} vehicleStatus={null} onStatusSaved={() => {}} />) })
}
it('espera la consulta antes de mostrar la unidad o la ausencia de asignación', async () => {
  let resolve!: (value: unknown) => void
  mock.profile.mockReturnValue(new Promise(r => { resolve = r }))
  await render()
  expect(container.querySelector('[role="status"]')?.textContent).toContain('Cargando tu unidad')
  expect(container.textContent).not.toContain('Cuenta sin unidad asignada')
  await act(async () => resolve({ data: { user_id: 'one', display_name: 'Ana', vehicle_id: 1 }, error: null }))
  expect(container.textContent).toContain('Ana')
  expect(container.textContent).not.toContain('Cuenta sin unidad asignada')
})
it('muestra falta de asignación solamente tras respuesta vacía', async () => {
  mock.profile.mockResolvedValue({ data: null, error: null })
  await render()
  expect(container.textContent).toContain('Cuenta sin unidad asignada')
})
it('descarta una respuesta pendiente después de cerrar sesión', async () => {
  let resolve!: (value: unknown) => void
  mock.profile.mockReturnValue(new Promise(r => { resolve = r }))
  await render()
  await act(async () => mock.listener('SIGNED_OUT', null))
  await act(async () => resolve({ data: { display_name: 'Obsoleto' }, error: null }))
  expect(container.textContent).toContain('Ingresá')
  expect(container.textContent).not.toContain('Obsoleto')
})
it('distingue error de red de falta de unidad y recupera con Reintentar', async () => {
  mock.profile.mockRejectedValueOnce(new Error('fetch failed'))
  await render()
  expect(container.textContent).toContain('No pudimos cargar tu unidad')
  expect(container.textContent).not.toContain('Cuenta sin unidad asignada')
  mock.profile.mockResolvedValueOnce({ data: { user_id: 'one', display_name: 'Ana', vehicle_id: 1 }, error: null })
  const retry = Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Reintentar')!
  retry.focus()
  expect(document.activeElement).toBe(retry)
  expect(retry.type).toBe('button')
  await act(async () => retry.click())
  expect(container.textContent).toContain('Ana')
  expect(container.querySelector('[role="alert"]')).toBeNull()
})
