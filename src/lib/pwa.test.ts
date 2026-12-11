import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

interface ManifestShape {
  name: string
  short_name: string
  start_url: string
  display: string
  background_color: string
  theme_color: string
  icons: Array<{ src: string; sizes: string; type: string }>
}

describe('PWA básica sin service worker', () => {
  it('tiene manifest.webmanifest válido e íconos existentes', () => {
    const manifestPath = resolve(process.cwd(), 'public/manifest.webmanifest')
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as ManifestShape

    expect(manifest.short_name).toBe('¿Cuánto Falta?')
    expect(manifest.display).toBe('standalone')
    expect(manifest.start_url).toBe('/')
    expect(manifest.icons.length).toBeGreaterThanOrEqual(2)

    for (const icon of manifest.icons) {
      const rel = icon.src.replace(/^\//, '')
      const bytes = readFileSync(resolve(process.cwd(), 'public', rel))
      expect(bytes.length).toBeGreaterThan(100)
      if (icon.type === 'image/png') {
        expect(bytes.subarray(0, 4).toString('hex')).toBe('89504e47')
      }
    }
  })

  it('index.html enlaza manifest y apple-touch-icon, y no registra Service Worker', () => {
    const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8')
    expect(html).toContain('rel="manifest" href="/manifest.webmanifest"')
    expect(html).toContain('apple-touch-icon')
    expect(html).not.toContain('serviceWorker')

    const installHook = readFileSync(
      resolve(process.cwd(), 'src/hooks/useInstallPrompt.ts'),
      'utf8'
    )
    const mainTsx = readFileSync(resolve(process.cwd(), 'src/main.tsx'), 'utf8')
    expect(installHook).not.toContain('serviceWorker')
    expect(mainTsx).not.toContain('serviceWorker')
  })
})
