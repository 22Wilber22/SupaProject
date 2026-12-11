// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { FAVORITAS_STORAGE_KEY, useFavoritas } from './useFavoritas'

declare global {
  // React 19 exige este flag para usar act() en jsdom fuera de Jest
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

function createStorageMock(): Storage {
  const store = new Map<string, string>()
  return {
    get length() {
      return store.size
    },
    clear: () => store.clear(),
    getItem: (key: string) => store.get(key) ?? null,
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    removeItem: (key: string) => {
      store.delete(key)
    },
    setItem: (key: string, value: string) => {
      store.set(key, String(value))
    },
  }
}

function Harness() {
  const { favoritas, add, remove, isFav, registrarUso, clear } = useFavoritas()
  return (
    <div>
      <span data-testid="count">{favoritas.length}</span>
      <span data-testid="is-fav-4">{String(isFav(4, 1))}</span>
      <span data-testid="json">{JSON.stringify(favoritas)}</span>
      <button type="button" data-testid="add-4" onClick={() => add(4, 1)} />
      <button type="button" data-testid="add-2" onClick={() => add(2, 1)} />
      <button type="button" data-testid="use-4" onClick={() => registrarUso(4, 1)} />
      <button type="button" data-testid="remove-2" onClick={() => remove(2, 1)} />
      <button type="button" data-testid="clear" onClick={() => clear()} />
    </div>
  )
}

describe('useFavoritas persistencia al recargar la app', () => {
  let container: HTMLDivElement
  let root: Root | null = null

  beforeAll(() => {
    // Node 26 expone localStorage como undefined sin --localstorage-file;
    // aseguramos una instancia Storage real en window y globalThis para jsdom.
    if (typeof window.localStorage?.getItem !== 'function') {
      const storage = createStorageMock()
      Object.defineProperty(window, 'localStorage', {
        value: storage,
        configurable: true,
        writable: true,
      })
      Object.defineProperty(globalThis, 'localStorage', {
        value: storage,
        configurable: true,
        writable: true,
      })
    }
  })

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    window.localStorage.clear()
    container = document.createElement('div')
    document.body.appendChild(container)
  })

  afterEach(() => {
    if (root) {
      act(() => {
        root?.unmount()
      })
      root = null
    }
    container?.remove()
  })

  function mountFresh(): void {
    root = createRoot(container)
    act(() => {
      root!.render(<Harness />)
    })
  }

  function unmountSimulatingClose(): void {
    act(() => {
      root?.unmount()
    })
    root = null
  }

  it('persiste favoritas y uses en cf_favoritas y los restaura al recargar', () => {
    mountFresh()

    act(() => {
      container.querySelector<HTMLButtonElement>('[data-testid="add-4"]')?.click()
      container.querySelector<HTMLButtonElement>('[data-testid="add-2"]')?.click()
      container.querySelector<HTMLButtonElement>('[data-testid="use-4"]')?.click()
      container.querySelector<HTMLButtonElement>('[data-testid="use-4"]')?.click()
    })

    // Simular cerrar/recargar pestaña desmontando el árbol React completo
    unmountSimulatingClose()

    const raw = window.localStorage.getItem(FAVORITAS_STORAGE_KEY)
    expect(raw).not.toBeNull()
    const stored = JSON.parse(raw!) as Array<{ stop_id: number; route_id: number; uses: number }>
    expect(stored).toHaveLength(2)
    expect(stored.find((f) => f.stop_id === 4)?.uses).toBe(2)

    // Nuevo montaje desde cero simulando recarga (F5)
    mountFresh()

    expect(container.querySelector('[data-testid="count"]')?.textContent).toBe('2')
    expect(container.querySelector('[data-testid="is-fav-4"]')?.textContent).toBe('true')
    const restored = JSON.parse(
      container.querySelector('[data-testid="json"]')?.textContent ?? '[]'
    ) as Array<{ stop_id: number; uses: number }>
    expect(restored.find((f) => f.stop_id === 4)?.uses).toBe(2)
    expect(restored.find((f) => f.stop_id === 2)?.uses).toBe(0)
  })

  it('mantiene vacío tras clear() y recarga, y descarta entradas inválidas en cf_favoritas', () => {
    window.localStorage.setItem(
      FAVORITAS_STORAGE_KEY,
      JSON.stringify([
        { stop_id: 4, route_id: 1, added_at: '2026-12-10T18:00:00Z', uses: 3 },
        { stop_id: 'mal', route_id: 1, added_at: '2026-12-10T18:00:00Z', uses: 1 },
        { stop_id: 2, route_id: 1, added_at: '', uses: -1 },
      ])
    )

    mountFresh()
    expect(container.querySelector('[data-testid="count"]')?.textContent).toBe('1')
    expect(container.querySelector('[data-testid="is-fav-4"]')?.textContent).toBe('true')

    act(() => {
      container.querySelector<HTMLButtonElement>('[data-testid="clear"]')?.click()
    })
    unmountSimulatingClose()
    mountFresh()

    expect(container.querySelector('[data-testid="count"]')?.textContent).toBe('0')
    expect(window.localStorage.getItem(FAVORITAS_STORAGE_KEY)).toBe('[]')
  })
})
