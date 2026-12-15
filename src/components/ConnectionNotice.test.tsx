// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { ConnectionNotice } from './ConnectionNotice'

it('anuncia carga, error y reconexión y permite reintentar con botón nativo', () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const container = document.createElement('div')
  const root = createRoot(container)
  const retry = vi.fn()
  const render = (loading: boolean, error: string | null, realtimeState: 'connecting' | 'subscribed' | 'error', dark = false) => {
    act(() => root.render(<ConnectionNotice loading={loading} error={error} realtimeState={realtimeState} onRetry={retry} dark={dark} />))
  }
  try {
    render(true, null, 'connecting')
    expect(container.querySelector('[role="status"]')?.textContent).toContain('Cargando')
    expect(container.querySelector('button')).toBeNull()
    render(false, 'Internal DB error', 'error')
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('Revisá tu conexión')
    expect(container.textContent).not.toContain('Internal DB error')
    act(() => container.querySelector('button')!.click())
    expect(retry).toHaveBeenCalledOnce()
    render(false, null, 'error', true)
    expect(container.textContent).toContain('Se perdió la conexión en vivo')
    expect(container.querySelector('button')?.className).toContain('btn--mint')
    render(false, null, 'connecting')
    expect(container.querySelector('[role="status"]')?.textContent).toContain('Conectando')
    render(false, null, 'subscribed')
    expect(container.textContent).toBe('')
  } finally { act(() => root.unmount()) }
})

it('permite enfocar Reintentar y anuncia el error con texto en ambos temas', () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  try {
    for (const dark of [false, true]) {
      act(() => root.render(<ConnectionNotice loading={false} error={null} realtimeState="error" onRetry={() => {}} dark={dark} />))
      const button = container.querySelector('button')!
      button.focus()
      expect(document.activeElement).toBe(button)
      expect(button.textContent).toBe('Reintentar')
      expect(button.disabled).toBe(false)
      expect(button.type).toBe('button')
      expect(container.querySelector('[role="alert"]')?.getAttribute('aria-live')).toBe('assertive')
    }
  } finally { act(() => root.unmount()); container.remove() }
})
