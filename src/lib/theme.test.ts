import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { cssVarName, hexToRgbTriplet, theme, type ThemeToken } from './theme'

const read = (file: string) => readFileSync(resolve(process.cwd(), file), 'utf8')

function rootVars(css: string): Map<string, string> {
  const root = css.match(/:root\s*\{([\s\S]*?)\}/)
  if (!root) throw new Error('styles.css no tiene :root')
  const vars = new Map<string, string>()
  for (const [, name, value] of root[1].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
    vars.set(name, value.trim().toLowerCase())
  }
  return vars
}

describe('tokens de color: una sola fuente', () => {
  const css = read('src/styles.css')
  const vars = rootVars(css)

  it.each(Object.keys(theme) as ThemeToken[])('styles.css define %s igual que theme.ts', (token) => {
    expect(vars.get(cssVarName(token))).toBe(theme[token].toLowerCase())
  })

  it.each(['text', 'primary', 'user'] as const)('--color-%s-rgb coincide con el hex', (token) => {
    expect(vars.get(`--color-${token}-rgb`)).toBe(hexToRgbTriplet(theme[token]))
  })

  it('styles.css no tiene hex fuera de :root', () => {
    const withoutRoot = css.replace(/:root\s*\{[\s\S]*?\}/, '')
    expect(withoutRoot.match(/#[0-9a-f]{3,8}\b/gi) ?? []).toEqual([])
  })

  it('cada var(--color-*) usada está definida', () => {
    const used = new Set([...css.matchAll(/var\((--color-[\w-]+)\)/g)].map((m) => m[1]))
    for (const name of used) expect(vars.has(name), name).toBe(true)
  })

  it('index.html y el manifest usan primary y bg', () => {
    expect(read('index.html')).toContain(`<meta name="theme-color" content="${theme.primary}" />`)
    const manifest = JSON.parse(read('public/manifest.webmanifest'))
    expect(manifest.theme_color.toLowerCase()).toBe(theme.primary)
    expect(manifest.background_color.toLowerCase()).toBe(theme.bg)
  })
})

describe('tokens de color en el panel de flota', () => {
  const vars = rootVars(read('src/styles.css'))
  const fleetCss = read('src/components/fleet/fleet.css')

  it('fleet.css no tiene hex sueltos', () => {
    expect(fleetCss.match(/#[0-9a-f]{3,8}\b/gi) ?? []).toEqual([])
  })

  it('cada var(--color-*) de fleet.css está definida en :root', () => {
    const used = new Set([...fleetCss.matchAll(/var\((--color-[\w-]+)\)/g)].map((m) => m[1]))
    expect(used.size).toBeGreaterThan(0)
    for (const name of used) expect(vars.has(name), name).toBe(true)
  })
})
