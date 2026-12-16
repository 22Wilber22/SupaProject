import { describe, expect, it } from 'vitest'
import { testRoutesEnabled } from './testRoutes'

describe('testRoutesEnabled', () => {
  it('queda apagado por defecto', () => {
    expect(testRoutesEnabled('', undefined)).toBe(false)
    expect(testRoutesEnabled('?rutas=otra', undefined)).toBe(false)
  })

  it('se enciende con ?rutas=prueba o con la variable de entorno', () => {
    expect(testRoutesEnabled('?rutas=prueba', undefined)).toBe(true)
    expect(testRoutesEnabled('?x=1&rutas=prueba', undefined)).toBe(true)
    expect(testRoutesEnabled('', '1')).toBe(true)
  })
})
