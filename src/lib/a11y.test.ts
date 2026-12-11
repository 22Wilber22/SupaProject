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
    ['texto principal claro', '#123437', '#f8f6ee'],
    ['eyebrow verde', '#00684f', '#f8f6ee'],
    ['texto secundario / nota', '#435754', '#f8f6ee'],
    ['caption sobre tarjeta', '#435754', '#fffefa'],
    ['botón Soy pasajero', '#123330', '#a8edcc'],
    ['botón primario', '#ffffff', '#146149'],
    ['botón ruta directa', '#ffffff', '#2e6550'],
    ['chip GPS', '#146149', '#d9f2e4'],
    ['badge Datos simulados', '#634500', '#fae6a3'],
    ['nav activo', '#00684f', '#ddf3e7'],
    ['texto motorista oscuro', '#b8d1d0', '#173b3f'],
    ['botón Compartir ubicación oscuro', '#ffffff', '#2f5a61'],
    ['botón mint oscuro', '#102f33', '#a4e7c6'],
    ['placeholder oscuro', '#a9c5c0', '#1a3f43'],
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


describe('contraste de los avisos de conexión usando los colores actuales del CSS', () => {
  const css = readFileSync(resolve(process.cwd(), 'src/styles.css'), 'utf8')
  function color(selector: string, property: string): string {
    const block = css.split(`${selector} {`)[1]?.split('}')[0] ?? ''
    const value = block.match(new RegExp(`(?:^|[;\\s])${property}:\\s*(#[0-9a-f]{6})`))?.[1]
    if (!value) throw new Error(`No se encontró ${property} de ${selector}`)
    return value
  }
  it.each([
    ['.muted', '.card'],
    ['.muted-dark', '.card--dark'],
    ['.btn--primary', '.btn--primary'],
    ['.btn--mint', '.btn--mint'],
    ['.alert--error', '.alert--error'],
  ])('verifica contraste >= 4.5:1 para %s sobre %s', (foreground, background) => {
    expect(contrastRatio(color(foreground, 'color'), color(background, 'background'))).toBeGreaterThanOrEqual(4.5)
  })
})
