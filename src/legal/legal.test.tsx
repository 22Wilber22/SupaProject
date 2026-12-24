import { existsSync, readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { EliminarCuenta } from './EliminarCuenta'
import { RUTAS_LEGALES } from './enlaces'
import { PAISES } from './paises'
import { Privacidad } from './Privacidad'
import { datosPendientes, RESPONSABLE } from './responsable'
import { Terminos } from './Terminos'

const texto = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
const privacidad = renderToStaticMarkup(<Privacidad />)
const terminos = renderToStaticMarkup(<Terminos />)
const eliminar = renderToStaticMarkup(<EliminarCuenta />)

describe('páginas legales', () => {
  it('cada enlace tiene su archivo y el build lo incluye', () => {
    const config = readFileSync('vite.config.ts', 'utf8')
    for (const ruta of Object.values(RUTAS_LEGALES)) {
      expect(existsSync(`.${ruta}/index.html`)).toBe(true)
      expect(config).toContain(`${ruta.slice(1)}/index.html`)
      expect(readFileSync(`.${ruta}/index.html`, 'utf8')).toContain(`data-pagina="${ruta.slice(1)}"`)
    }
  })

  it('el aviso de privacidad trae lo que pide la ley (art. 24)', () => {
    const t = texto(privacidad)
    for (const parte of [
      'Dirección:', 'Correo:', 'Posición en vivo:', 'Recorrido:', 'Con qué base los usamos',
      'Quién más los procesa', 'Tus derechos', 'Retirar tu permiso', 'Cambios a este aviso', 'Cookies',
    ]) expect(t).toContain(parte)
    for (const derecho of PAISES.sv.derechos) expect(t).toContain(derecho.nombre)
  })

  it('los términos dicen que los tiempos son estimados y que no es oficial', () => {
    expect(texto(terminos)).toContain('Los tiempos son estimados')
    expect(texto(terminos)).toContain('No es un servicio oficial')
  })

  it('mientras falte un dato, las tres páginas avisan que son borrador', () => {
    const esperado = datosPendientes().length > 0
    for (const html of [privacidad, terminos, eliminar]) {
      expect(html.includes('Borrador sin publicar')).toBe(esperado)
    }
  })

  it('datosPendientes lista solo lo que falta', () => {
    const completo = { nombre: 'A', correo: 'a@b.co', domicilio: 'C', diasRecorrido: 30 }
    expect(datosPendientes(completo)).toEqual([])
    expect(datosPendientes({ ...completo, correo: '' })).toEqual(['correo de contacto'])
  })

  it('el borrado automático del SQL usa los mismos días que publica el aviso', () => {
    if (RESPONSABLE.diasRecorrido === null) return
    expect(readFileSync('supabase/privacidad.sql', 'utf8')).toContain(
      `borrar_recorridos_viejos(${RESPONSABLE.diasRecorrido})`
    )
  })
})
