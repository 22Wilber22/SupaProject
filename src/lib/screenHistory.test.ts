import { describe, expect, it } from 'vitest'
import { HISTORY_KEY, HOME_SCREEN, readScreen, withAppState } from './screenHistory'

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
