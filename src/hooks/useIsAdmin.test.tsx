// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useIsAdmin } from './useIsAdmin'

const mock = vi.hoisted(() => ({
  session: null as unknown,
  listener: (() => {}) as (event: string, session: unknown) => void,
  rpc: vi.fn(),
}))

vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: mock.session } }),
      onAuthStateChange: (listener: typeof mock.listener) => {
        mock.listener = listener
        return { data: { subscription: { unsubscribe() {} } } }
      },
    },
    rpc: mock.rpc,
  },
}))

let container: HTMLDivElement
let root: Root
let value: boolean | null = null

function Probe() {
  value = useIsAdmin()
  return null
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement('div')
  root = createRoot(container)
  value = null
})

afterEach(() => {
  act(() => root.unmount())
  vi.clearAllMocks()
})

async function render() {
  await act(async () => root.render(<Probe />))
  await act(async () => {})
}

it('sin sesión (pasajero) no consulta a Supabase', async () => {
  mock.session = null
  await render()
  expect(value).toBe(false)
  expect(mock.rpc).not.toHaveBeenCalled()
})

it('con sesión pregunta a is_admin() y respeta la respuesta', async () => {
  mock.session = { user: { id: 'u1' } }
  mock.rpc.mockResolvedValue({ data: true, error: null })
  await render()
  expect(mock.rpc).toHaveBeenCalledWith('is_admin')
  expect(value).toBe(true)
})

it('si la consulta falla o dice que no, no es admin', async () => {
  mock.session = { user: { id: 'u1' } }
  mock.rpc.mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'x' } })
  await render()
  expect(value).toBe(false)
  mock.rpc.mockResolvedValue({ data: 'true', error: null })
  await act(async () => mock.listener('SIGNED_IN', { user: { id: 'u2' } }))
  await act(async () => {})
  expect(value).toBe(false)
})

it('al cerrar sesión deja de ser admin', async () => {
  mock.session = { user: { id: 'u1' } }
  mock.rpc.mockResolvedValue({ data: true, error: null })
  await render()
  expect(value).toBe(true)
  await act(async () => mock.listener('SIGNED_OUT', null))
  expect(value).toBe(false)
})
