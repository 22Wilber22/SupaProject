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
    ['primario sobre fondo (eyebrow, enlaces)', theme.primary, theme.bg],
    ['texto secundario / nota', theme.muted, theme.bg],
    ['caption sobre tarjeta', theme.muted, theme.surface],
    ['blanco sobre primario (botón primario, tarjeta de inicio)', theme.surface, theme.primary],
    ['primario sobre chip (chip GPS, nav activo, Subís aquí)', theme.primary, theme.chip],
    ['primario sobre superficie alterna (etiqueta de lugar)', theme.primary, theme.surfaceAlt],
    ['enlace Volver', theme.primaryStrong, theme.bg],
    ['noche sobre acento (Soy pasajero, Compartir ubicación)', theme.night, theme.accent],
    ['acento sobre noche (Volver en modo motorista)', theme.accent, theme.night],
    ['badge Datos simulados', theme.simText, theme.simBg],
    ['texto oscuro sobre tarjeta oscura', theme.textDark, theme.surfaceDark],
    ['etiqueta de campo oscuro', theme.labelDark, theme.surfaceDark],
    ['eyebrow oscuro', theme.eyebrowDark, theme.night],
    ['blanco sobre btn-dark', theme.surface, theme.btnDark],
    ['blanco sobre botón secundario oscuro', theme.surface, theme.btnDarkSecondary],
    ['placeholder oscuro', theme.placeholderDark, theme.inputDark],
    ['aviso de conexión correcta', theme.okText, theme.chip],
  ]

  it.each(pairs)('cumple contraste AA (>= 4.5:1) para %s', (_label, fg, bg) => {
    expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(4.5)
  })

  const graphics: Array<[string, string, string]> = [
    ['tramo secundario sobre el mapa', theme.routeAlt, theme.surface],
    ['línea de ruta sobre el mapa', theme.primary, theme.surface],
    ['foco visible claro', theme.focus, theme.bg],
    ['foco visible oscuro', theme.accent, theme.night],
  ]

  it.each(graphics)('cumple contraste de gráficos (>= 3:1) para %s', (_label, fg, bg) => {
    expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(3)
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
  const rootBlock = css.match(/:root\s*\{([\s\S]*?)\}/)?.[1] ?? ''
  const tokens = new Map(
    [...rootBlock.matchAll(/(--[\w-]+)\s*:\s*(#[0-9a-f]{6})\s*;/gi)].map(([, name, hex]) => [name, hex.toLowerCase()]),
  )
  function color(selector: string, property: string): string {
    const block = css.split(`${selector} {`)[1]?.split('}')[0] ?? ''
    const raw = block.match(new RegExp(`(?:^|[;\\s])${property}:\\s*(#[0-9a-f]{6}|var\\(--[\\w-]+\\))`, 'i'))?.[1]
    const value = raw?.startsWith('var(') ? tokens.get(raw.slice(4, -1)) : raw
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
