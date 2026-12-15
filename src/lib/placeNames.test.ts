import { expect, it } from 'vitest'
import { readablePlaceName } from './placeNames'
it.each([null, undefined, '', '  ', '(TODO: nombre real)', 'TODO: nombre real'])('usa respaldo para %s', name => {
  expect(readablePlaceName(name, 'Parada 4')).toBe('Parada 4')
})
it('conserva el nombre y elimina solo el marcador pendiente', () => {
  expect(readablePlaceName('Parada 4 (TODO: nombre real)', 'Parada 4')).toBe('Parada 4')
  expect(readablePlaceName('  Parque Cuscatlán  ', 'Parada 4')).toBe('Parque Cuscatlán')
})
