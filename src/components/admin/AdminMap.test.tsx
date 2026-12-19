// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AdminMap } from './AdminMap'
import type { StopDraft } from '../../lib/adminRoutes'

const PATH: [number, number][] = [
  [13.7, -89.24],
  [13.7, -89.22],
  [13.7, -89.205],
]
const XSS = '<img src=x onerror="window.__hackMapa=1">'
const STOPS: StopDraft[] = [
  { key: 'a', id: 1, name: XSS, lat: 13.7, lng: -89.235 },
  { key: 'b', id: 2, name: 'Centro', lat: 13.7, lng: -89.21 },
]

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
})

async function render(mode: 'trazado' | 'paradas') {
  const noop = vi.fn()
  await act(async () => {
    root.render(
      <AdminMap
        mode={mode}
        path={PATH}
        stops={STOPS}
        otherPaths={[]}
        selectedStop={1}
        fitKey="1"
        onMapClick={noop}
        onPathPointMove={noop}
        onPathPointRemove={noop}
        onStopMove={noop}
        onSelectStop={noop}
      />
    )
  })
}

it('en modo trazado muestra un punto arrastrable por vértice y las paradas numeradas', async () => {
  await render('trazado')
  expect(container.querySelectorAll('.admin-vertex')).toHaveLength(3)
  const pins = Array.from(container.querySelectorAll('.admin-stop')).map((el) => el.textContent)
  expect(pins).toEqual(['1', '2'])
  expect(container.querySelector('.admin-stop--selected')?.textContent).toBe('2')
})

it('en modo paradas oculta los vértices', async () => {
  await render('paradas')
  expect(container.querySelectorAll('.admin-vertex')).toHaveLength(0)
  expect(container.querySelectorAll('.admin-stop')).toHaveLength(2)
})

it('no interpreta HTML en los nombres de parada', async () => {
  await render('paradas')
  expect(container.querySelector('img[src="x"]')).toBeNull()
  expect((window as unknown as { __hackMapa?: number }).__hackMapa).toBeUndefined()
})
