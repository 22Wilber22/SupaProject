import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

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
    ['texto principal claro', '#101b41', '#f5f7ff'],
    ['eyebrow azul', '#243bd6', '#f5f7ff'],
    ['texto secundario / nota', '#465273', '#f5f7ff'],
    ['caption sobre tarjeta', '#465273', '#ffffff'],
    ['botón Soy pasajero', '#101b41', '#ff873d'],
    ['botón primario', '#ffffff', '#243bd6'],
    ['botón ruta directa', '#ffffff', '#243bd6'],
    ['chip GPS', '#243bd6', '#e2eaff'],
    ['badge Datos simulados', '#634500', '#fae6a3'],
    ['nav activo', '#243bd6', '#e3ebff'],
    ['texto motorista oscuro', '#cedafb', '#19284c'],
    ['botón Compartir ubicación oscuro', '#ffffff', '#354aab'],
    ['botón naranja oscuro', '#0c1634', '#ff873d'],
    ['placeholder oscuro', '#b7c7eb', '#172347'],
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
