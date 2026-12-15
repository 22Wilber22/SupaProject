import { describe, expect, it } from 'vitest'
import { geoErrorMessage } from './geo'

describe('geoErrorMessage', () => {
  it('traduce permiso denegado', () => {
    expect(geoErrorMessage({ code: 1 })).toMatch(/permiso/)
  })
  it('traduce posición no disponible', () => {
    expect(geoErrorMessage({ code: 2 })).toMatch(/no pudo encontrar/)
  })
  it('traduce tiempo agotado', () => {
    expect(geoErrorMessage({ code: 3 })).toMatch(/tardó demasiado/)
  })
  it('da un mensaje genérico para códigos desconocidos', () => {
    expect(geoErrorMessage({ code: 99 })).toMatch(/No pudimos leer tu ubicación/)
  })
  it('nunca incluye el texto en inglés del navegador', () => {
    for (const code of [1, 2, 3, 99]) {
      expect(geoErrorMessage({ code })).not.toMatch(/timeout|expired|denied|unavailable/i)
    }
  })
})
