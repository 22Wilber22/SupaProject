import { describe, expect, it } from 'vitest'
import { HISTORY_KEY, HOME_SCREEN, readScreen, readTrip, withAppState } from './screenHistory'

describe('readScreen', () => {
  it('sin estado guardado arranca en elegir rol', () => {
    expect(readScreen(null)).toEqual(HOME_SCREEN)
    expect(readScreen({ otra: 1 })).toEqual(HOME_SCREEN)
  })

  it('lee la pantalla guardada', () => {
    expect(readScreen({ [HISTORY_KEY]: { mode: 'passenger', tab: 'mapa' } })).toEqual({
      mode: 'passenger',
      tab: 'mapa',
    })
  })

  it('ignora valores raros', () => {
    expect(readScreen({ [HISTORY_KEY]: { mode: '<script>', tab: 'mapa' } })).toEqual(HOME_SCREEN)
    expect(readScreen({ [HISTORY_KEY]: { mode: 'passenger', tab: 'x' } })).toEqual({
      mode: 'passenger',
      tab: 'inicio',
    })
    expect(readScreen({ [HISTORY_KEY]: 'passenger' })).toEqual(HOME_SCREEN)
  })
})

describe('withAppState', () => {
  it('conserva lo que otros guardaron en history.state', () => {
    expect(withAppState({ ajeno: true }, HOME_SCREEN)).toEqual({
      ajeno: true,
      [HISTORY_KEY]: HOME_SCREEN,
    })
  })
})

describe('readTrip', () => {
  const place = { kind: 'place', id: -5, name: 'Metrocentro', lat: 13.705, lng: -89.213 }

  it('lee parada y destino guardados', () => {
    const state = withAppState(null, { stopId: 3, place: { routeId: 1, place } })
    expect(readTrip(state)).toEqual({ stopId: 3, place: { routeId: 1, place } })
  })

  it('sin nada guardado no elige parada ni destino', () => {
    expect(readTrip(null)).toEqual({ stopId: null, place: null })
  })

  it('descarta un destino alterado o raro', () => {
    const bad = [
      { ...place, kind: 'script' },
      { ...place, lat: 'x' },
      { ...place, lat: 999 },
      { ...place, name: '' },
      { ...place, name: 'a'.repeat(500) },
    ]
    for (const p of bad) {
      expect(readTrip(withAppState(null, { place: { routeId: 1, place: p } })).place).toBeNull()
    }
    expect(readTrip(withAppState(null, { stopId: '3' })).stopId).toBeNull()
  })

  it('guardar la pantalla no borra la parada ni el destino', () => {
    const withTrip = withAppState(null, { stopId: 3, place: { routeId: 1, place } })
    const after = withAppState(withTrip, { mode: 'passenger', tab: 'mapa' })
    expect(readTrip(after).stopId).toBe(3)
    expect(readScreen(after)).toEqual({ mode: 'passenger', tab: 'mapa' })
  })
})
