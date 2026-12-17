// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AdminView } from './AdminView'

const XSS = '<img src=x onerror="window.__hack=1">'

const mock = vi.hoisted(() => ({
  session: null as unknown,
  rpc: vi.fn(),
  routes: [] as unknown[],
  stops: [] as unknown[],
}))

vi.mock('../../lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: mock.session } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      signInWithPassword: vi.fn(),
      signOut: vi.fn(),
    },
    rpc: mock.rpc,
    from: (table: string) => ({
      select: () => ({
        order: async () => ({ data: table === 'routes' ? mock.routes : mock.stops, error: null }),
      }),
    }),
  },
}))

// Leaflet no corre en jsdom: un mapa falso con botones que simulan clics.
vi.mock('./AdminMap', () => {
  const points: [number, number][] = [
    [13.7, -89.24],
    [13.7, -89.205],
    [13.7, -89.22],
  ]
  let n = 0
  return {
    default: ({ onMapClick }: { onMapClick: (lat: number, lng: number) => void }) => (
      <button type="button" data-testid="map" onClick={() => onMapClick(...points[n++ % 3])}>
        mapa
      </button>
    ),
  }
})

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  mock.session = { user: { id: 'admin-1' } }
  mock.routes = [
    { id: 1, name: 'Ruta 102', direction: 'Hacia La Libertad', path: [[13.7, -89.24], [13.7, -89.205]] },
    { id: 2, name: XSS, direction: 'Ida', path: [[13.7, -89.24], [13.7, -89.205]] },
  ]
  mock.stops = [{ id: 5, route_id: 1, seq: 1, name: XSS, lat: 13.7, lng: -89.22 }]
  mock.rpc.mockImplementation(async (fn: string) =>
    fn === 'is_admin' ? { data: true, error: null } : { data: 3, error: null }
  )
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.clearAllMocks()
})

async function render() {
  await act(async () => {
    root.render(<AdminView onExit={() => {}} />)
  })
  // Deja terminar el chequeo de admin, la carga de datos y el editor diferido.
  for (let i = 0; i < 5; i += 1) await act(async () => {})
}

function button(text: string): HTMLButtonElement {
  const found = Array.from(container.querySelectorAll('button')).find((b) =>
    b.textContent?.includes(text)
  )
  if (!found) throw new Error(`No hay botón «${text}»`)
  return found as HTMLButtonElement
}

async function click(el: HTMLElement) {
  await act(async () => el.click())
  for (let i = 0; i < 3; i += 1) await act(async () => {})
}

async function type(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  await act(async () => {
    setter.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

it('sin sesión no muestra nada del panel ni consulta a Supabase', async () => {
  mock.session = null
  await render()
  expect(container.textContent).toContain('Tu sesión se cerró')
  expect(container.textContent).not.toContain('Ruta 102')
  expect(container.querySelector('input')).toBeNull()
  expect(mock.rpc).not.toHaveBeenCalled()
})

it('vuelve a preguntar a Supabase: si la cuenta no es admin, no muestra rutas', async () => {
  mock.rpc.mockResolvedValue({ data: false, error: null })
  await render()
  expect(mock.rpc).toHaveBeenCalledWith('is_admin')
  expect(container.textContent).toContain('Esta cuenta no tiene acceso.')
  expect(container.textContent).not.toContain('Ruta 102')
})

it('si falta el SQL tampoco muestra el panel', async () => {
  mock.rpc.mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'x' } })
  await render()
  expect(container.textContent).toContain('Esta cuenta no tiene acceso.')
  expect(container.textContent).not.toContain('Ruta 102')
})

it('muestra nombres con HTML como texto, sin ejecutarlo', async () => {
  await render()
  expect(container.textContent).toContain('Ruta 102')
  expect(container.textContent).toContain(XSS)
  await click(button('Ruta 102'))
  const stopInput = container.querySelector<HTMLInputElement>('#admin-stop-0')!
  expect(stopInput.value).toBe(XSS)
  expect(container.querySelector('img[src="x"]')).toBeNull()
  expect((window as unknown as { __hack?: number }).__hack).toBeUndefined()
})

it('crea una ruta nueva y la manda con parámetros a admin_guardar_ruta', async () => {
  await render()
  await click(button('+ Nueva'))
  const [name, direction] = Array.from(container.querySelectorAll<HTMLInputElement>('.admin-fields input'))
  await type(name, "  Ruta '); drop table routes;--  ")
  await type(direction, 'Ida')
  const map = container.querySelector<HTMLButtonElement>('[data-testid="map"]')!
  await click(map)
  await click(map)
  await click(button('Paradas'))
  await click(map)
  await click(button('Crear ruta'))

  expect(mock.rpc).toHaveBeenCalledWith('admin_guardar_ruta', {
    p_route: {
      id: null,
      name: "Ruta '); drop table routes;--",
      direction: 'Ida',
      path: [
        [13.7, -89.24],
        [13.7, -89.205],
      ],
    },
    p_stops: [{ id: null, name: 'Parada 1', lat: 13.7, lng: -89.22 }],
  })
})

it('no manda nada si falta el nombre, y muestra qué corregir', async () => {
  await render()
  await click(button('+ Nueva'))
  const map = container.querySelector<HTMLButtonElement>('[data-testid="map"]')!
  await click(map)
  await click(map)
  await click(button('Crear ruta'))
  expect(mock.rpc).not.toHaveBeenCalledWith('admin_guardar_ruta', expect.anything())
  expect(container.textContent).toContain('Nombre de la ruta: falta escribirlo.')
})

it('si Supabase rechaza el permiso, lo dice en español', async () => {
  mock.rpc.mockImplementation(async (fn: string) =>
    fn === 'is_admin'
      ? { data: true, error: null }
      : { data: null, error: { code: '42501', message: 'permission denied for table routes' } }
  )
  await render()
  await click(button('Ruta 102'))
  const nameInput = container.querySelector<HTMLInputElement>('.admin-fields input')!
  await type(nameInput, 'Ruta 102 B')
  await click(button('Guardar cambios'))
  expect(container.textContent).toContain('Esta cuenta no tiene permiso de admin.')
  expect(container.textContent).not.toContain('permission denied')
})

it('no deja cambiar de ruta con cambios sin guardar', async () => {
  await render()
  await click(button('Ruta 102'))
  const nameInput = container.querySelector<HTMLInputElement>('.admin-fields input')!
  await type(nameInput, 'Ruta 102 cambiada')
  await click(button('Ida'))
  expect(container.textContent).toContain('Tenés cambios sin guardar')
  expect(nameInput.isConnected).toBe(true)
  expect(nameInput.value).toBe('Ruta 102 cambiada')
})
