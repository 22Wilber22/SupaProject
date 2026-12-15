import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { theme } from './theme'

function relativeLuminance(hex: string): number {
  const clean = hex.replace('#', '')
  const r = parseInt(clean.slice(0, 2), 16) / 255
  const g = parseInt(clean.slice(2, 4), 16) / 255
  const b = parseInt(clean.slice(4, 6), 16) / 255
  const toLinear = (c: number) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b)
}

function contrastRatio(fg: string, bg: string): number {
  const l1 = relativeLuminance(fg)
  const l2 = relativeLuminance(bg)
  const lighter = Math.max(l1, l2)
  const darker = Math.min(l1, l2)
  return (lighter + 0.05) / (darker + 0.05)
}

describe('accesibilidad WCAG AA y áreas táctiles >= 44 px', () => {
  const pairs: Array<[string, string, string]> = [
    ['texto principal claro', theme.text, theme.bg],
    ['eyebrow', theme.primary, theme.bg],
    ['texto secundario / nota', theme.muted, theme.bg],
    ['caption sobre tarjeta', theme.muted, theme.surface],
    ['botón Soy pasajero', theme.text, theme.accent],
    ['botón primario', theme.surface, theme.primary],
    ['chip GPS', theme.primary, theme.chip],
    ['badge Datos simulados', theme.simText, theme.simBg],
    ['nav activo', theme.primary, theme.chip],
    ['texto motorista oscuro', theme.textDark, theme.surfaceDark],
    ['botón Compartir ubicación oscuro', theme.surface, theme.btnDark],
    ['botón acento oscuro', theme.night, theme.accent],
    ['placeholder oscuro', theme.placeholderDark, theme.inputDark],
  ]

  it.each(pairs)('cumple contraste AA (>= 4.5:1) para %s', (_label, fg, bg) => {
    expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(4.5)
  })

  it('define áreas táctiles >= 44px y foco visible claro/oscuro en styles.css', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/styles.css'), 'utf8')
    expect(css).toContain('min-height: 44px')
    expect(css).toContain('min-width: 44px')
    expect(css).toContain(':focus-visible')
    expect(css).toContain('.app-viewport--dark button:focus-visible')
  })
})
