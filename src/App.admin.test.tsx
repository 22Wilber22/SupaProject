// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { RouteRow } from './types/transit'

const ROUTE: RouteRow = {
  id: 1,
  name: 'Ruta demo',
  direction: 'Hacia el centro',
  path: [
    [13.7, -89.24],
    [13.7, -89.205],
  ],
}

const mock = vi.hoisted(() => ({ isAdmin: false, adminLoaded: vi.fn() }))

vi.mock('./hooks/useIsAdmin', () => ({ useIsAdmin: () => mock.isAdmin }))

vi.mock('./components/admin/AdminView', () => {
  mock.adminLoaded()
  return { default: () => <div data-testid="admin-panel">panel</div> }
})

vi.mock('./components/LazyTransitMap', () => ({
  LazyTransitMap: () => <div data-testid="map" />,
}))

vi.mock('./hooks/useTransitData', () => ({
  useTransitData: () => ({
    loading: false,
    error: null,
    realtimeState: 'subscribed',
    routes: [ROUTE],
    route: ROUTE,
    stops: [],
    destinations: [],
    vehicles: [],
    vehicle: null,
    vehicleStatus: null,
    nowMs: 0,
    reload: () => {},
    applyLocalStatus: () => {},
  }),
}))

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.clearAllMocks()
})

async function renderApp() {
  const { App } = await import('./App')
  await act(async () => {
    root.render(<App />)
  })
}

function findButton(text: string): HTMLButtonElement | undefined {
  return Array.from(container.querySelectorAll('button')).find((b) =>
    b.textContent?.includes(text)
  )
}

it('sin cuenta admin no hay acceso al panel ni se descarga su código', async () => {
  mock.isAdmin = false
  window.history.replaceState(null, '', '/?admin=1')
  await renderApp()
  expect(findButton('Panel admin')).toBeUndefined()
  expect(container.querySelector('[data-testid="admin-panel"]')).toBeNull()
  expect(mock.adminLoaded).not.toHaveBeenCalled()
  window.history.replaceState(null, '', '/')
})

it('con una cuenta que Supabase confirma admin aparece el botón y abre el panel', async () => {
  mock.isAdmin = true
  await renderApp()
  const open = findButton('Panel admin')
  expect(open).toBeDefined()
  await act(async () => open!.click())
  for (let i = 0; i < 3; i += 1) await act(async () => {})
  expect(container.querySelector('[data-testid="admin-panel"]')).not.toBeNull()
})
